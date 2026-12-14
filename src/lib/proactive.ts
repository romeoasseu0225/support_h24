import { db } from './db'
import { detectAll, type Anomaly } from './bpay/detectors'
import { proactiveDetectionAvailable } from './bpay/readonly'
import { notifyProactiveAlerts } from './notify'

export type ScanResult = {
  detected: number
  created: number
  updated: number
  /** true si une alerte Slack est réellement partie. */
  notified: boolean
  skipped: boolean
}

/** Minuit du jour courant : la clé d'unicité des alertes est (signature, jour). */
function today(): Date {
  const date = new Date()
  return new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  )
}

const SEVERITY_MAP = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
} as const

/**
 * Scanne les transactions du jour et enregistre les anomalies.
 *
 * Ré-exécutable sans dommage : une anomalie déjà connue voit ses chiffres
 * actualisés au lieu de créer un doublon, et une alerte déjà traitée par
 * l'équipe n'est jamais rouverte automatiquement.
 */
export async function runProactiveScan(): Promise<ScanResult> {
  if (!(await proactiveDetectionAvailable())) {
    return { detected: 0, created: 0, updated: 0, notified: false, skipped: true }
  }

  const anomalies = await detectAll()
  const day = today()

  // Rattachement compte marchand → dossier de suivi, résolu en une passe.
  const merchantIds = anomalies
    .map((anomaly) => anomaly.merchantId)
    .filter((id): id is number => id !== null)

  const links = await db.clientMerchant.findMany({
    where: { merchantId: { in: merchantIds } },
    select: { merchantId: true, clientId: true },
  })
  const clientByMerchant = new Map(
    links.map((link) => [link.merchantId, link.clientId]),
  )

  const fresh: Anomaly[] = []
  let created = 0
  let updated = 0

  for (const anomaly of anomalies) {
    const existing = await db.proactiveAlert.findUnique({
      where: {
        signature_detectedOn: { signature: anomaly.signature, detectedOn: day },
      },
      select: { id: true, status: true },
    })

    const data = {
      kind: anomaly.kind,
      severity: SEVERITY_MAP[anomaly.severity],
      merchantId: anomaly.merchantId,
      merchantName: anomaly.merchantName,
      clientId: anomaly.merchantId
        ? (clientByMerchant.get(anomaly.merchantId) ?? null)
        : null,
      title: anomaly.title,
      facts: anomaly.facts as never,
    }

    if (existing) {
      // Les chiffres évoluent dans la journée ; le traitement humain, lui,
      // ne doit pas être écrasé par un nouveau passage du détecteur.
      await db.proactiveAlert.update({
        where: { id: existing.id },
        data: { title: data.title, facts: data.facts, severity: data.severity },
      })
      updated += 1
    } else {
      await db.proactiveAlert.create({
        data: { ...data, signature: anomaly.signature, detectedOn: day },
      })
      created += 1
      fresh.push(anomaly)
    }
  }

  // Une seule alerte groupée pour ce qui vient d'apparaître. Le filtrage par
  // gravité est appliqué côté notification, où le seuil est réglable.
  let notified = false
  if (fresh.length > 0) {
    const clientNames = new Map(
      (
        await db.client.findMany({
          where: {
            id: {
              in: [...new Set(fresh.map((a) => a.merchantId))]
                .filter((id): id is number => id !== null)
                .map((id) => clientByMerchant.get(id))
                .filter((id): id is string => Boolean(id)),
            },
          },
          select: { id: true, name: true },
        })
      ).map((client) => [client.id, client.name]),
    )

    notified = await notifyProactiveAlerts(
      fresh.map((anomaly) => ({
        title: anomaly.title,
        merchantName: anomaly.merchantName,
        severity: anomaly.severity,
        clientName: anomaly.merchantId
          ? (clientNames.get(clientByMerchant.get(anomaly.merchantId) ?? '') ??
            null)
          : null,
      })),
    ).catch(() => false)
  }

  return {
    detected: anomalies.length,
    created,
    updated,
    notified,
    skipped: false,
  }
}
