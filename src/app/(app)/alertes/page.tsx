import { Suspense } from 'react'
import { requireUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { aiUsable } from '@/lib/ai/settings'
import { proactiveDetectionAvailable } from '@/lib/bpay/readonly'
import { Card, CardHeader, PageHeader } from '@/components/ui'
import { AlertsPanel } from './alerts-panel'
import { CountryPanel } from './country-panel'
import { LiveBanner } from './live-banner'

export const metadata = { title: 'Alertes — SupportH24' }

export default async function AlertesPage() {
  await requireUser()

  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)

  const [alerts, clients, detectionReady] = await Promise.all([
    db.proactiveAlert.findMany({
      where: { detectedOn: { gte: startOfDay } },
      orderBy: [{ severity: 'desc' }, { createdAt: 'desc' }],
      include: {
        client: { select: { id: true, name: true } },
      },
    }),
    db.client.findMany({
      where: { archivedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    proactiveDetectionAvailable(),
  ])

  return (
    <>
      <PageHeader
        title="Détection proactive"
        description="Anomalies relevées sur les transactions du jour, avant toute réclamation client."
      />

      <div data-tour="alertes.direct">
        <LiveBanner />
      </div>

      {/* Le tableau interroge la base métier, distante et partagée. Il est isolé
          dans sa propre frontière pour que sa latence n'empêche pas les alertes
          — qui vivent dans notre base — de s'afficher tout de suite. */}
      {detectionReady ? (
        <Suspense fallback={<CountrySkeleton />}>
          <CountryPanel />
        </Suspense>
      ) : null}

      <div data-tour="alertes.liste">
        <AlertsPanel
          alerts={alerts.map((alert) => ({
            id: alert.id,
            kind: alert.kind,
            severity: alert.severity,
            title: alert.title,
            merchantId: alert.merchantId,
            merchantName: alert.merchantName,
            facts: alert.facts as Record<string, string | number>,
            draftMessage: alert.draftMessage,
            status: alert.status,
            client: alert.client,
          }))}
          clients={clients}
          detectionReady={detectionReady}
          aiReady={await aiUsable()}
        />
      </div>
    </>
  )
}

/**
 * Réserve visuelle pendant l'interrogation de la base métier. Elle reprend la
 * hauteur approximative du tableau : sans elle, l'arrivée des données pousserait
 * la liste des alertes vers le bas au moment où l'utilisateur commence à la lire.
 */
function CountrySkeleton() {
  return (
    <Card className="mb-6">
      <CardHeader
        title="Transactions par pays"
        description="Lecture de la base métier…"
      />
      <div className="space-y-2 px-5 pb-5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-8 animate-pulse rounded-md bg-subtle" />
        ))}
      </div>
    </Card>
  )
}
