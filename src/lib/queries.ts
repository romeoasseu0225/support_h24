import type { Prisma } from '@prisma/client'
import { db } from './db'
import { getSlaByStage, riskScore, silenceState, type RiskScore, type SilenceState } from './cadence'

const CLIENT_CARD_SELECT = {
  id: true,
  name: true,
  type: true,
  stage: true,
  satisfaction: true,
  lastContactAt: true,
  nextAction: true,
  nextActionAt: true,
  whatsappGroup: true,
  createdAt: true,
  owner: { select: { id: true, name: true, avatarColor: true } },
  _count: {
    select: {
      blockers: { where: { status: { not: 'RESOLVED' } } },
    },
  },
} satisfies Prisma.ClientSelect

export type ClientCard = Prisma.ClientGetPayload<{
  select: typeof CLIENT_CARD_SELECT
}> & {
  silence: SilenceState
  risk: RiskScore
}

export type ClientPage = {
  clients: ClientCard[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export const CLIENTS_PAGE_SIZE = 25

/**
 * Charge une page du portefeuille. La pagination se fait en base : depuis
 * l'import des marchands, la liste dépasse la centaine de dossiers et tout
 * rapatrier pour n'en afficher que vingt-cinq serait du gâchis.
 */
export async function listClientsPage(
  where: Prisma.ClientWhereInput = {},
  page = 1,
  pageSize = CLIENTS_PAGE_SIZE,
): Promise<ClientPage> {
  const filter: Prisma.ClientWhereInput = { archivedAt: null, ...where }
  const total = await db.client.count({ where: filter })
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  // Un numéro de page hors bornes (filtre modifié, lien périmé) ramène sur la
  // dernière page plutôt que sur une liste vide sans explication.
  const current = Math.min(Math.max(1, page), pageCount)

  const clients = await listClients(where, {
    skip: (current - 1) * pageSize,
    take: pageSize,
  })

  return { clients, total, page: current, pageSize, pageCount }
}

/**
 * Charge le portefeuille avec silence et risque déjà calculés. Les compteurs de
 * blocages critiques passent par une agrégation séparée : un `_count` filtré par
 * sévérité en plus du `_count` par statut n'est pas exprimable en une passe.
 */
export async function listClients(
  where: Prisma.ClientWhereInput = {},
  range?: { skip: number; take: number },
): Promise<ClientCard[]> {
  const [slaByStage, clients, criticalCounts] = await Promise.all([
    getSlaByStage(),
    db.client.findMany({
      where: { archivedAt: null, ...where },
      select: CLIENT_CARD_SELECT,
      orderBy: { name: 'asc' },
      ...(range ?? {}),
    }),
    db.blocker.groupBy({
      by: ['clientId'],
      where: { status: { not: 'RESOLVED' }, severity: 'CRITICAL' },
      _count: { _all: true },
    }),
  ])

  const criticalByClient = new Map(
    criticalCounts.map((row) => [row.clientId, row._count._all]),
  )

  return clients.map((client) => {
    const openBlockers = client._count.blockers
    const criticalBlockers = criticalByClient.get(client.id) ?? 0

    return {
      ...client,
      silence: silenceState(client, slaByStage),
      risk: riskScore(
        { ...client, openBlockers, criticalBlockers },
        slaByStage,
      ),
    }
  })
}

export type PortfolioStats = {
  activeClients: number
  inProduction: number
  overdueTasks: number
  openBlockers: number
  averageSatisfaction: number | null
  byStage: { stage: string; count: number }[]
}

export async function portfolioStats(): Promise<PortfolioStats> {
  const [byStage, overdueTasks, openBlockers, satisfaction] = await Promise.all([
    db.client.groupBy({
      by: ['stage'],
      where: { archivedAt: null },
      _count: { _all: true },
    }),
    db.followUpTask.count({ where: { status: { in: ['OPEN', 'ESCALATED'] } } }),
    db.blocker.count({ where: { status: { not: 'RESOLVED' } } }),
    db.client.findMany({
      where: { archivedAt: null, satisfaction: { not: null } },
      select: { satisfaction: true },
    }),
  ])

  const SCORES = {
    VERY_SATISFIED: 5,
    SATISFIED: 4,
    NEUTRAL: 3,
    DISSATISFIED: 2,
    CRITICAL: 1,
  } as const

  const average =
    satisfaction.length > 0
      ? satisfaction.reduce((sum, c) => sum + SCORES[c.satisfaction!], 0) /
        satisfaction.length
      : null

  const counts = new Map(byStage.map((row) => [row.stage, row._count._all]))
  const total = byStage.reduce((sum, row) => sum + row._count._all, 0)

  return {
    activeClients: total - (counts.get('LOST') ?? 0),
    inProduction: counts.get('PRODUCTION') ?? 0,
    overdueTasks,
    openBlockers,
    averageSatisfaction: average,
    byStage: byStage.map((row) => ({
      stage: row.stage,
      count: row._count._all,
    })),
  }
}
