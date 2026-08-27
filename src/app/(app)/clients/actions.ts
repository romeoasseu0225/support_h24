'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { BLOCKER_SIDE_LABELS } from '@/lib/constants'
import { notifyCriticalBlocker } from '@/lib/notify'

const STAGES = [
  'CONTACT',
  'CADRAGE',
  'INTEGRATION',
  'SANDBOX',
  'RECETTE',
  'PRODUCTION',
  'SUSPENDED',
  'LOST',
] as const

const SATISFACTIONS = [
  'VERY_SATISFIED',
  'SATISFIED',
  'NEUTRAL',
  'DISSATISFIED',
  'CRITICAL',
] as const

const CHANNELS = ['WHATSAPP', 'EMAIL', 'CALL', 'MEETING', 'OTHER'] as const

/** Un champ <select> vide arrive en chaîne vide, pas en undefined. */
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .transform((v) => (v === '' ? undefined : v))
    .pipe(z.enum(values).optional())

const optionalText = z
  .string()
  .transform((v) => (v.trim() === '' ? undefined : v.trim()))
  .optional()

const optionalDate = z
  .string()
  .transform((v) => (v === '' ? undefined : new Date(v)))
  .optional()

export type ActionState = { error?: string; ok?: boolean }

// ------------------------------------------------------------ Création client

const createSchema = z.object({
  name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères'),
  type: z.enum(['CLIENT', 'PARTNER', 'PROSPECT']),
  stage: z.enum(STAGES),
  ownerId: optionalText,
  groupId: optionalText,
  whatsappGroup: optionalText,
  contactName: optionalText,
  contactEmail: optionalText,
  contactPhone: optionalText,
})

export async function createClient(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser()

  const parsed = createSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  // Chaque client démarre avec la checklist d'intégration complète : sans elle,
  // il n'y a rien à cocher et le suivi retombe sur la mémoire de l'équipe.
  const templates = await db.milestoneTemplate.findMany({
    where: { isActive: true },
    select: { id: true },
  })

  const client = await db.client.create({
    data: {
      ...parsed.data,
      milestones: {
        create: templates.map((t) => ({ templateId: t.id })),
      },
    },
    select: { id: true },
  })

  revalidatePath('/', 'layout')
  redirect(`/clients/${client.id}`)
}

// ------------------------------------------------------- Enregistrer un contact

const contactSchema = z.object({
  clientId: z.string().min(1),
  channel: z.enum(CHANNELS),
  occurredAt: z.string().min(1, 'Date requise'),
  summary: z.string().trim().min(3, 'Décrivez brièvement l’échange'),
  stageAfter: optionalEnum(STAGES),
  satisfactionAfter: optionalEnum(SATISFACTIONS),
  nextAction: optionalText,
  nextActionAt: optionalDate,
})

/**
 * Le geste central de l'application. Enregistrer un contact remet à zéro le
 * compteur de silence et referme les relances ouvertes — c'est la seule façon
 * de les fermer, pour qu'on ne puisse pas les faire disparaître sans agir.
 */
export async function logContact(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser()

  const parsed = contactSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  const data = parsed.data
  const occurredAt = new Date(data.occurredAt)

  const client = await db.client.findUnique({
    where: { id: data.clientId },
    select: { id: true, lastContactAt: true },
  })
  if (!client) return { error: 'Client introuvable' }

  await db.$transaction(async (tx) => {
    const contact = await tx.contact.create({
      data: {
        clientId: data.clientId,
        userId: user.id,
        channel: data.channel,
        occurredAt,
        summary: data.summary,
        stageAfter: data.stageAfter,
        satisfactionAfter: data.satisfactionAfter,
        nextAction: data.nextAction,
        nextActionAt: data.nextActionAt,
        source: 'MANUAL',
      },
      select: { id: true },
    })

    await tx.client.update({
      where: { id: data.clientId },
      data: {
        // Saisir un échange antérieur ne doit pas faire reculer le compteur.
        ...(!client.lastContactAt || occurredAt > client.lastContactAt
          ? { lastContactAt: occurredAt }
          : {}),
        ...(data.stageAfter ? { stage: data.stageAfter } : {}),
        ...(data.satisfactionAfter
          ? { satisfaction: data.satisfactionAfter }
          : {}),
        nextAction: data.nextAction ?? null,
        nextActionAt: data.nextActionAt ?? null,
      },
    })

    await tx.followUpTask.updateMany({
      where: { clientId: data.clientId, status: { in: ['OPEN', 'ESCALATED'] } },
      data: {
        status: 'DONE',
        completedAt: new Date(),
        closedByContactId: contact.id,
      },
    })

    await tx.activityLog.create({
      data: {
        userId: user.id,
        clientId: data.clientId,
        action: 'CONTACT_LOGGED',
        meta: { channel: data.channel, stageAfter: data.stageAfter ?? null },
      },
    })
  })

  revalidatePath('/', 'layout')
  return { ok: true }
}

// ------------------------------------------------------------------- Blocages

const blockerSchema = z.object({
  clientId: z.string().min(1),
  title: z.string().trim().min(3, 'Intitulé trop court'),
  description: optionalText,
  side: z.enum(['BPAY', 'CLIENT', 'THIRD_PARTY']),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  category: optionalText,
})

export async function createBlocker(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser()

  const parsed = blockerSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  const blocker = await db.blocker.create({
    data: { ...parsed.data, assigneeId: user.id, origin: 'MANUAL' },
    select: {
      title: true,
      side: true,
      severity: true,
      client: { select: { id: true, name: true } },
    },
  })

  if (blocker.severity === 'CRITICAL') {
    await notifyCriticalBlocker({
      title: blocker.title,
      clientId: blocker.client.id,
      clientName: blocker.client.name,
      side: BLOCKER_SIDE_LABELS[blocker.side],
    }).catch(() => {})
  }

  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function setBlockerStatus(blockerId: string, status: string) {
  await requireUser()

  const valid = ['OPEN', 'IN_PROGRESS', 'WAITING_CLIENT', 'RESOLVED'] as const
  if (!valid.includes(status as (typeof valid)[number])) return

  await db.blocker.update({
    where: { id: blockerId },
    data: {
      status: status as (typeof valid)[number],
      resolvedAt: status === 'RESOLVED' ? new Date() : null,
    },
  })

  revalidatePath('/', 'layout')
}

// ------------------------------------------------------------------- Jalons

export async function toggleMilestone(milestoneId: string) {
  await requireUser()

  const milestone = await db.clientMilestone.findUnique({
    where: { id: milestoneId },
    select: { status: true },
  })
  if (!milestone) return

  const done = milestone.status === 'DONE'
  await db.clientMilestone.update({
    where: { id: milestoneId },
    data: {
      status: done ? 'PENDING' : 'DONE',
      doneAt: done ? null : new Date(),
      doneBy: done ? null : 'TEAM',
    },
  })

  revalidatePath('/', 'layout')
}
