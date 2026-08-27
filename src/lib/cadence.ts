import type { CadenceRule, Client, Stage, TaskReason } from '@prisma/client'
import { db } from './db'
import { DEFAULT_SILENCE_SLA_DAYS, SATISFACTION_SCORE } from './constants'
import {
  notifyEscalations,
  notifyNewFollowUps,
  type NotifiableClient,
} from './notify'

const DAY_MS = 24 * 60 * 60 * 1000

export function daysBetween(from: Date, to: Date = new Date()): number {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS)
}

export type SilenceState = {
  /** Jours écoulés depuis le dernier contact réel (ou la création du client). */
  days: number
  /** Seuil toléré pour l'étape courante. 0 = aucune relance automatique. */
  slaDays: number
  breached: boolean
  /** Part du délai consommée, bornée à 1. */
  ratio: number
  health: 'GREEN' | 'AMBER' | 'RED'
}

type SilenceInput = Pick<Client, 'stage' | 'lastContactAt' | 'createdAt'>

/**
 * Un client jamais contacté est mesuré depuis sa création : sans cela, il
 * échapperait indéfiniment à la relance — exactement le trou qu'on veut fermer.
 */
export function silenceState(
  client: SilenceInput,
  slaByStage: Record<Stage, number>,
): SilenceState {
  const reference = client.lastContactAt ?? client.createdAt
  const days = Math.max(0, daysBetween(reference))
  const slaDays = slaByStage[client.stage] ?? 0

  if (slaDays <= 0) {
    return { days, slaDays: 0, breached: false, ratio: 0, health: 'GREEN' }
  }

  const ratio = Math.min(1, days / slaDays)
  const breached = days >= slaDays

  return {
    days,
    slaDays,
    breached,
    ratio,
    health: breached ? 'RED' : ratio >= 0.7 ? 'AMBER' : 'GREEN',
  }
}

export async function getSlaByStage(): Promise<Record<Stage, number>> {
  const rules = await db.cadenceRule.findMany()
  const map = { ...DEFAULT_SILENCE_SLA_DAYS }
  for (const rule of rules) {
    map[rule.stage] = rule.maxSilenceDays
  }
  return map
}

export async function getCadenceRules(): Promise<Map<Stage, CadenceRule>> {
  const rules = await db.cadenceRule.findMany()
  return new Map(rules.map((r) => [r.stage, r]))
}

export type RiskInput = SilenceInput &
  Pick<Client, 'id' | 'name' | 'satisfaction'> & {
    openBlockers: number
    criticalBlockers: number
  }

export type RiskScore = {
  /** 0 (sain) à 100 (décrochage imminent). */
  score: number
  level: 'LOW' | 'MEDIUM' | 'HIGH'
  reasons: string[]
}

/**
 * Score de risque de décrochage. Sans télémétrie produit, il ne repose que sur
 * ce que l'équipe et le client déclarent : silence, satisfaction, blocages.
 * Il sert à trier le portefeuille, pas à décider seul.
 */
export function riskScore(
  client: RiskInput,
  slaByStage: Record<Stage, number>,
): RiskScore {
  const silence = silenceState(client, slaByStage)
  const reasons: string[] = []
  let score = 0

  // Silence : jusqu'à 45 points, et on dépasse le seuil sans plafonner tout de suite.
  if (silence.slaDays > 0) {
    const overdueRatio = silence.days / silence.slaDays
    const silencePoints = Math.min(45, Math.round(overdueRatio * 30))
    score += silencePoints
    if (silence.breached) {
      reasons.push(
        `Sans contact depuis ${silence.days} jours (seuil : ${silence.slaDays})`,
      )
    }
  }

  // Satisfaction déclarée : jusqu'à 30 points.
  if (client.satisfaction) {
    const satPoints = (5 - SATISFACTION_SCORE[client.satisfaction]) * 7.5
    score += satPoints
    if (satPoints >= 22) {
      reasons.push('Satisfaction déclarée basse')
    }
  }

  // Blocages ouverts : jusqu'à 25 points.
  if (client.openBlockers > 0) {
    score += Math.min(15, client.openBlockers * 5)
    reasons.push(
      `${client.openBlockers} blocage${client.openBlockers > 1 ? 's' : ''} ouvert${client.openBlockers > 1 ? 's' : ''}`,
    )
  }
  if (client.criticalBlockers > 0) {
    score += 10
    reasons.push(`${client.criticalBlockers} blocage critique`)
  }

  const bounded = Math.max(0, Math.min(100, Math.round(score)))
  return {
    score: bounded,
    level: bounded >= 60 ? 'HIGH' : bounded >= 30 ? 'MEDIUM' : 'LOW',
    reasons,
  }
}

export type SweepResult = {
  tasksCreated: number
  tasksEscalated: number
  tasksClosed: number
}

/**
 * Balayage du portefeuille : ouvre les relances dues, escalade celles qu'on a
 * laissé traîner, et referme celles qu'un contact a rendues caduques.
 * Idempotent — on peut le lancer aussi souvent qu'on veut.
 */
export async function runCadenceSweep(now: Date = new Date()): Promise<SweepResult> {
  const rules = await getCadenceRules()
  const slaByStage = { ...DEFAULT_SILENCE_SLA_DAYS }
  for (const [stage, rule] of rules) {
    slaByStage[stage] = rule.maxSilenceDays
  }

  const result: SweepResult = { tasksCreated: 0, tasksEscalated: 0, tasksClosed: 0 }

  // Accumulés pendant le balayage, notifiés en une seule alerte à la fin.
  const opened: NotifiableClient[] = []
  const escalated: NotifiableClient[] = []

  // Les deux lectures de tête sont indépendantes : autant les mener de front.
  const [clients, escalationTarget] = await Promise.all([
    db.client.findMany({
      where: { archivedAt: null, stage: { notIn: ['LOST'] } },
      select: {
        id: true,
        name: true,
        stage: true,
        ownerId: true,
        lastContactAt: true,
        nextAction: true,
        nextActionAt: true,
        createdAt: true,
        tasks: {
          where: { status: { in: ['OPEN', 'ESCALATED'] } },
          select: { id: true, reason: true, createdAt: true, status: true },
        },
      },
    }),
    db.user.findFirst({
      where: { role: 'ADMIN', isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    }),
  ])

  // Tout est décidé en mémoire, puis écrit en une seule fois. Une écriture par
  // client ferait autant d'allers-retours vers une base distante — c'est ce qui
  // rendait le balayage insupportablement lent.
  const toCreate: {
    clientId: string
    assigneeId: string | null
    reason: TaskReason
    detail: string
    dueAt: Date
  }[] = []

  for (const client of clients) {
    const silence = silenceState(client, slaByStage)

    // 1. Relance pour silence dépassé — une seule tâche ouverte à la fois.
    const hasSilenceTask = client.tasks.some((t) => t.reason === 'SILENCE_SLA')
    if (silence.breached && !hasSilenceTask) {
      toCreate.push({
        clientId: client.id,
        assigneeId: client.ownerId,
        reason: 'SILENCE_SLA',
        detail: `Aucun contact depuis ${silence.days} jours (seuil de ${silence.slaDays} jours à l'étape courante).`,
        dueAt: now,
      })
      opened.push({
        id: client.id,
        name: client.name,
        detail: `sans contact depuis ${silence.days} jours`,
      })
    }

    // 2. Prochaine action arrivée à échéance sans avoir été traitée.
    const hasActionTask = client.tasks.some((t) => t.reason === 'NEXT_ACTION_DUE')
    const actionOverdue =
      client.nextActionAt !== null && client.nextActionAt <= now
    if (actionOverdue && !hasActionTask) {
      toCreate.push({
        clientId: client.id,
        assigneeId: client.ownerId,
        reason: 'NEXT_ACTION_DUE',
        detail: client.nextAction ?? 'Action planifiée arrivée à échéance.',
        dueAt: client.nextActionAt!,
      })
      opened.push({
        id: client.id,
        name: client.name,
        detail: client.nextAction ?? 'action arrivée à échéance',
      })
    }
  }

  if (toCreate.length > 0) {
    await db.followUpTask.createMany({ data: toCreate })
    result.tasksCreated = toCreate.length
  }

  // 3. Escalade des relances restées ouvertes trop longtemps.
  const openTasks = await db.followUpTask.findMany({
    where: { status: 'OPEN' },
    select: {
      id: true,
      createdAt: true,
      assigneeId: true,
      client: {
        select: {
          id: true,
          name: true,
          stage: true,
          group: {
            select: {
              members: {
                where: { user: { isActive: true } },
                orderBy: [{ isLead: 'desc' }, { addedAt: 'asc' }],
                select: { userId: true, isLead: true },
              },
            },
          },
        },
      },
    },
  })

  // Les escalades sont regroupées par destinataire : une mise à jour par
  // personne, au lieu d'une par tâche.
  const byTarget = new Map<string, string[]>()

  for (const task of openTasks) {
    const limitHrs = rules.get(task.client.stage)?.escalateAfterHrs ?? 48
    const ageHrs = (now.getTime() - task.createdAt.getTime()) / (60 * 60 * 1000)
    if (ageHrs < limitHrs) continue

    // Escalader vers l'équipe du dossier a du sens ; remonter à un admin qui
    // n'en a jamais entendu parler beaucoup moins. On ne renvoie pas non plus
    // la tâche à celui qui la laisse traîner.
    const members = task.client.group?.members ?? []
    const groupTarget =
      members.find((m) => m.isLead && m.userId !== task.assigneeId) ??
      members.find((m) => m.userId !== task.assigneeId)
    const targetId = groupTarget?.userId ?? escalationTarget?.id
    if (!targetId) continue

    byTarget.set(targetId, [...(byTarget.get(targetId) ?? []), task.id])
    escalated.push({
      id: task.client.id,
      name: task.client.name,
      detail: `relance ouverte depuis ${Math.floor(ageHrs)} h sans réponse`,
    })
  }

  for (const [targetId, taskIds] of byTarget) {
    const { count } = await db.followUpTask.updateMany({
      where: { id: { in: taskIds } },
      data: { status: 'ESCALATED', escalatedAt: now, escalatedToId: targetId },
    })
    result.tasksEscalated += count
  }

  // 4. Filet de sécurité : un contact postérieur rend la relance caduque.
  //    La fermeture nominale se fait à l'enregistrement du contact.
  const staleTasks = await db.followUpTask.findMany({
    where: { status: { in: ['OPEN', 'ESCALATED'] }, reason: 'SILENCE_SLA' },
    select: {
      id: true,
      createdAt: true,
      client: { select: { lastContactAt: true } },
    },
  })

  const staleIds = staleTasks
    .filter(
      (task) =>
        task.client.lastContactAt && task.client.lastContactAt > task.createdAt,
    )
    .map((task) => task.id)

  if (staleIds.length > 0) {
    const { count } = await db.followUpTask.updateMany({
      where: { id: { in: staleIds } },
      data: { status: 'DONE', completedAt: now },
    })
    result.tasksClosed = count
  }

  // Les alertes ne sont qu'un effet de bord : si Slack tombe, le balayage a
  // déjà fait son travail en base et ne doit pas échouer pour autant.
  await Promise.all([
    notifyNewFollowUps(opened),
    notifyEscalations(escalated),
  ]).catch(() => {})

  return result
}
