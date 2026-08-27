'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { aiAvailable, costUsd, formatCost } from '@/lib/ai/client'
import { normalizeCategories } from '@/lib/ai/normalize-categories'

export type NormalizeState = {
  error?: string
  notice?: string
  normalized?: number
  cost?: string
}

/** Au-delà, on découpe : la tâche est simple, inutile de charger la requête. */
const BATCH_SIZE = 40

/**
 * Rapproche les catégories écrites différemment pour un même problème. Sans
 * cette étape, « webhooks » et « signature webhook » restent deux frictions
 * distinctes et le regroupement inter-clients ne remonte jamais rien.
 */
export async function normalizeBlockerCategories(): Promise<NormalizeState> {
  await requireUser()

  if (!aiAvailable()) {
    return {
      error:
        "ANTHROPIC_API_KEY n'est pas renseignée — la normalisation est indisponible.",
    }
  }

  const pending = await db.blocker.findMany({
    where: { category: { not: null }, canonicalCategory: null },
    select: { id: true, category: true, title: true },
    take: BATCH_SIZE,
  })

  if (pending.length === 0) {
    return { notice: 'Toutes les catégories sont déjà normalisées.' }
  }

  const known = await db.blocker.findMany({
    where: { canonicalCategory: { not: null } },
    select: { canonicalCategory: true },
    distinct: ['canonicalCategory'],
  })

  try {
    const { mappings, usage } = await normalizeCategories({
      rawCategories: pending.map((blocker) => ({
        category: blocker.category!,
        title: blocker.title,
      })),
      existingCanonical: known
        .map((row) => row.canonicalCategory!)
        .filter(Boolean),
    })

    const byOriginal = new Map(
      mappings.map((mapping) => [
        mapping.original.trim().toLowerCase(),
        mapping.canonical.trim().toLowerCase(),
      ]),
    )

    let updated = 0
    for (const blocker of pending) {
      const canonical = byOriginal.get(blocker.category!.trim().toLowerCase())
      if (!canonical) continue

      await db.blocker.update({
        where: { id: blocker.id },
        data: { canonicalCategory: canonical },
      })
      updated += 1
    }

    await db.aiAnalysis.create({
      data: {
        kind: 'PRODUCT_FRICTION',
        status: 'DONE',
        model: 'claude-opus-5',
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        result: { mappings } as never,
        completedAt: new Date(),
      },
    })

    revalidatePath('/blocages')

    return {
      normalized: updated,
      cost: formatCost(costUsd(usage)),
      ...(updated < pending.length
        ? {
            notice: `${pending.length - updated} catégorie(s) sans correspondance renvoyée, laissées en l'état.`,
          }
        : {}),
    }
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : 'Échec de la normalisation des catégories.',
    }
  }
}
