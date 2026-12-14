'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { inferStage, listMerchants } from '@/lib/bpay/merchants'
import { proactiveDetectionAvailable } from '@/lib/bpay/readonly'

export type SyncState = {
  error?: string
  success?: string
  created?: number
  linked?: number
  skipped?: number
}

/**
 * Importe les marchands de `bpay_bd` comme dossiers de suivi.
 *
 * Deux principes :
 *  - le rattachement se fait par identifiant marchand, jamais par le nom :
 *    un nom change, un identifiant non ;
 *  - un dossier déjà présent n'est jamais écrasé. L'équipe a pu y corriger le
 *    nom, fixer une étape ou désigner un responsable : la base métier ne sait
 *    rien de tout cela et n'a pas à l'effacer.
 */
export async function syncMerchants(): Promise<SyncState> {
  await requireRole('ADMIN')

  if (!proactiveDetectionAvailable()) {
    return {
      error:
        "BPAY_DATABASE_URL ou BPAY_DB_NAME n'est pas renseignée — impossible de lire les marchands.",
    }
  }

  try {
    const merchants = await listMerchants()
    if (merchants.length === 0) {
      return { error: 'Aucun marchand trouvé dans la base métier.' }
    }

    const existing = await db.clientMerchant.findMany({
      select: { merchantId: true, clientId: true },
    })
    const known = new Map(existing.map((row) => [row.merchantId, row.clientId]))

    const templates = await db.milestoneTemplate.findMany({
      where: { isActive: true },
      select: { id: true },
    })

    let created = 0
    let linked = 0
    let skipped = 0

    for (const merchant of merchants) {
      if (known.has(merchant.id)) {
        skipped += 1
        continue
      }

      const name = merchant.nom?.trim() || `Marchand #${merchant.id}`

      // Un dossier saisi à la main avant l'import porte souvent déjà le bon
      // nom : on le rattache plutôt que d'en créer un doublon.
      const match = await db.client.findFirst({
        where: { name, archivedAt: null, merchants: { none: {} } },
        select: { id: true },
      })

      if (match) {
        await db.clientMerchant.create({
          data: {
            clientId: match.id,
            merchantId: merchant.id,
            label: merchant.nom ?? undefined,
          },
        })
        linked += 1
        continue
      }

      const client = await db.client.create({
        data: {
          name,
          type: 'CLIENT',
          stage: inferStage(merchant),
          contactPhone: merchant.contact ?? undefined,
          lastContactAt: merchant.lastTransactionAt ?? undefined,
          notes: [
            `Importé depuis bpay_bd (marchand #${merchant.id}).`,
            merchant.country ? `Pays : ${merchant.country}.` : null,
            merchant.transactions30d > 0
              ? `${merchant.transactions30d} transactions sur 30 jours, dont ${merchant.successes30d} abouties.`
              : 'Aucune transaction sur les 30 derniers jours.',
            merchant.callbackUrl ? null : 'Aucune URL de callback configurée.',
          ]
            .filter(Boolean)
            .join('\n'),
          milestones: { create: templates.map((t) => ({ templateId: t.id })) },
          merchants: {
            create: {
              merchantId: merchant.id,
              label: merchant.nom ?? undefined,
            },
          },
        },
        select: { id: true },
      })

      // Les alertes du jour déjà enregistrées héritent du rattachement.
      await db.proactiveAlert.updateMany({
        where: { merchantId: merchant.id, clientId: null },
        data: { clientId: client.id },
      })

      created += 1
    }

    revalidatePath('/', 'layout')

    const parts = [
      created > 0 ? `${created} dossier(s) créé(s)` : null,
      linked > 0 ? `${linked} rattaché(s) à un dossier existant` : null,
      `${skipped} déjà connu(s)`,
    ].filter(Boolean)

    return {
      success: `${merchants.length} marchands lus : ${parts.join(', ')}.`,
      created,
      linked,
      skipped,
    }
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? `Import impossible : ${error.message}`
          : 'Import impossible.',
    }
  }
}
