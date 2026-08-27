'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import {
  incrementalDelta,
  limitTranscriptToDays,
  messageFingerprint,
  parseWhatsappExport,
  SCOPE_DAYS,
  toTranscript,
  transcriptStats,
  type AnalysisScope,
} from '@/lib/whatsapp/parse'
import { costUsd, formatCost } from '@/lib/ai/client'
import { aiUnavailableReason, aiUsable } from '@/lib/ai/settings'
import {
  analyzeConversation,
  type ConversationAnalysis,
} from '@/lib/ai/analyze-conversation'

const MAX_BYTES = 12 * 1024 * 1024

export type ScopeOption = {
  scope: AnalysisScope
  messages: number
  estimatedTokens: number
  estimatedCost: string
  /** Dernière journée couverte par ce périmètre, au format ISO court. */
  latestDay: string | null
}

export type ImportState = {
  error?: string
  notice?: string
  imported?: {
    importId: string
    newMessages: number
    usefulMessages: number
    anchored: boolean
    aiReady: boolean
    periodFrom: string | null
    periodTo: string | null
    scopes: ScopeOption[]
  }
}

const SCOPES: AnalysisScope[] = ['LAST_DAY', 'LAST_WEEK', 'ALL']

/** Entrée ≈ transcript + consignes ; sortie ≈ 1 500 tokens quel que soit l'entrée. */
function estimate(transcript: string): { tokens: number; cost: number } {
  const tokens = Math.ceil(transcript.length / 3.5)
  return {
    tokens,
    cost: costUsd({ inputTokens: tokens + 1500, outputTokens: 1500 }),
  }
}

function describeScopes(transcript: string): ScopeOption[] {
  return SCOPES.map((scope) => {
    const limited = limitTranscriptToDays(transcript, SCOPE_DAYS[scope])
    const { tokens, cost } = estimate(limited)
    const lines = limited ? limited.split('\n') : []

    return {
      scope,
      messages: lines.length,
      estimatedTokens: tokens,
      estimatedCost: formatCost(cost),
      latestDay: lines.at(-1)?.slice(1, 11) ?? null,
    }
  })
}

/**
 * Étape 1 : lire le fichier, ne garder que les messages postérieurs au dernier
 * import, et annoncer le coût. Aucun appel IA ici — l'utilisateur décide
 * ensuite, en connaissant la dépense.
 */
export async function importConversation(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const user = await requireUser()

  const clientId = String(formData.get('clientId') ?? '')
  const file = formData.get('file')

  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Sélectionnez le fichier .txt exporté depuis WhatsApp.' }
  }
  if (file.size > MAX_BYTES) {
    return {
      error: `Fichier trop volumineux (${(file.size / 1024 / 1024).toFixed(1)} Mo, maximum 12 Mo).`,
    }
  }

  const client = await db.client.findUnique({
    where: { id: clientId },
    select: { id: true },
  })
  if (!client) return { error: 'Client introuvable.' }

  const raw = await file.text()
  const parsed = parseWhatsappExport(raw)

  if (parsed.messages.length === 0) {
    return {
      error:
        "Aucun message reconnu. Vérifiez qu'il s'agit bien du .txt produit par « Exporter la discussion » (sans les médias).",
    }
  }

  const previous = await db.whatsappImport.findFirst({
    where: { clientId },
    orderBy: { createdAt: 'desc' },
    select: { lastMessageHash: true, lastMessageAt: true },
  })

  const delta = incrementalDelta(
    parsed.messages,
    previous?.lastMessageHash ?? null,
    previous?.lastMessageAt ?? null,
  )

  if (delta.messages.length === 0) {
    return {
      notice:
        'Aucun message nouveau depuis le dernier import — rien à analyser, rien à payer.',
    }
  }

  const transcript = toTranscript(delta.messages)
  const stats = transcriptStats(delta.messages, transcript)

  if (stats.kept === 0) {
    return {
      notice: `${delta.messages.length} nouveaux messages, mais aucun contenu exploitable (médias et notices système uniquement).`,
    }
  }

  const last = delta.messages[delta.messages.length - 1]!
  const first = delta.messages[0]!

  const record = await db.whatsappImport.create({
    data: {
      clientId,
      uploadedById: user.id,
      fileName: file.name,
      // Seul le delta est conservé : les imports successifs concaténés
      // reconstituent l'historique sans jamais le stocker en double.
      rawText: transcript,
      messageCount: delta.messages.length,
      firstMessageAt: first.sentAt,
      lastMessageAt: last.sentAt,
      lastMessageHash: messageFingerprint(last),
    },
    select: { id: true },
  })

  revalidatePath(`/clients/${clientId}`)

  return {
    imported: {
      importId: record.id,
      newMessages: delta.messages.length,
      usefulMessages: stats.kept,
      anchored: delta.anchored,
      aiReady: await aiUsable(),
      periodFrom: first.sentAt.toISOString(),
      periodTo: last.sentAt.toISOString(),
      // L'import conserve tout le delta ; le périmètre ne restreint que ce
      // qu'on envoie au modèle, et donc ce qu'on paie.
      scopes: describeScopes(transcript),
    },
  }
}

export type AnalysisState = {
  error?: string
  analysis?: ConversationAnalysis
  analysisId?: string
  cost?: string
}

/** Étape 2 : l'analyse proprement dite, déclenchée explicitement. */
export async function runAnalysis(
  importId: string,
  scope: AnalysisScope = 'LAST_DAY',
): Promise<AnalysisState> {
  await requireUser()

  const blocked = await aiUnavailableReason()
  if (blocked) {
    return { error: `${blocked} L'import, lui, est conservé.` }
  }

  const record = await db.whatsappImport.findUnique({
    where: { id: importId },
    select: {
      id: true,
      rawText: true,
      clientId: true,
      client: { select: { name: true, stage: true } },
    },
  })
  if (!record) return { error: 'Import introuvable.' }

  const previousAnalysis = await db.aiAnalysis.findFirst({
    where: {
      clientId: record.clientId,
      kind: 'IMPORT_ANALYSIS',
      status: 'DONE',
      NOT: { importId },
    },
    orderBy: { createdAt: 'desc' },
    select: { result: true },
  })

  const analysisRow = await db.aiAnalysis.create({
    data: {
      clientId: record.clientId,
      importId: record.id,
      kind: 'IMPORT_ANALYSIS',
      status: 'RUNNING',
    },
    select: { id: true },
  })

  try {
    const previousSummary =
      (previousAnalysis?.result as { summary?: string } | null)?.summary ?? null

    // Le delta complet reste en base ; seul le périmètre choisi part au modèle.
    const scoped = limitTranscriptToDays(record.rawText, SCOPE_DAYS[scope])
    if (!scoped.trim()) {
      await db.aiAnalysis.update({
        where: { id: analysisRow.id },
        data: {
          status: 'ERROR',
          error: 'Périmètre vide',
          completedAt: new Date(),
        },
      })
      return {
        error:
          "Aucun message dans le périmètre choisi. Élargissez-le pour analyser.",
      }
    }

    const { analysis, usage } = await analyzeConversation({
      transcript: scoped,
      clientName: record.client.name,
      currentStage: record.client.stage,
      isIncremental: Boolean(previousAnalysis),
      previousSummary,
    })

    await db.aiAnalysis.update({
      where: { id: analysisRow.id },
      data: {
        status: 'DONE',
        model: 'claude-opus-5',
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        result: analysis as never,
        completedAt: new Date(),
      },
    })

    revalidatePath(`/clients/${record.clientId}`)

    return {
      analysis,
      analysisId: analysisRow.id,
      cost: formatCost(costUsd(usage)),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Échec de l'analyse."

    await db.aiAnalysis.update({
      where: { id: analysisRow.id },
      data: { status: 'ERROR', error: message, completedAt: new Date() },
    })

    return { error: message }
  }
}

/**
 * Étape 3 : l'humain garde la main. Rien n'entre dans le dossier sans un clic
 * explicite — l'IA propose, elle ne décide pas.
 */
export async function applyAnalysisBlockers(
  analysisId: string,
  indexes: number[],
): Promise<{ created: number; error?: string }> {
  const user = await requireUser()

  const row = await db.aiAnalysis.findUnique({
    where: { id: analysisId },
    select: { clientId: true, result: true },
  })
  if (!row?.clientId || !row.result) {
    return { created: 0, error: 'Analyse introuvable.' }
  }

  const analysis = row.result as unknown as ConversationAnalysis
  const selected = indexes
    .map((index) => analysis.blockers?.[index])
    .filter((blocker): blocker is NonNullable<typeof blocker> => Boolean(blocker))

  if (selected.length === 0) return { created: 0 }

  await db.blocker.createMany({
    data: selected.map((blocker) => ({
      clientId: row.clientId!,
      title: blocker.title,
      description: blocker.description,
      side: blocker.side,
      severity: blocker.severity,
      status: blocker.stillOpen ? ('OPEN' as const) : ('RESOLVED' as const),
      category: blocker.category,
      assigneeId: user.id,
      origin: 'AI' as const,
      // Rattache le blocage à l'analyse qui l'a fait remonter : c'est ce lien
      // qui permet ensuite de rapporter ce qu'un import a réellement apporté.
      analysisId,
      ...(blocker.stillOpen ? {} : { resolvedAt: new Date() }),
    })),
  })

  revalidatePath('/', 'layout')
  return { created: selected.length }
}
