import { requireUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { aiAvailable } from '@/lib/ai/client'
import { proactiveDetectionAvailable } from '@/lib/bpay/readonly'
import { PageHeader } from '@/components/ui'
import { AlertsPanel } from './alerts-panel'

export const metadata = { title: 'Alertes — BPay Support' }

export default async function AlertesPage() {
  await requireUser()

  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)

  const [alerts, clients] = await Promise.all([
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
  ])

  return (
    <>
      <PageHeader
        title="Détection proactive"
        description="Anomalies relevées sur les transactions du jour, avant toute réclamation client."
      />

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
        detectionReady={proactiveDetectionAvailable()}
        aiReady={aiAvailable()}
      />
    </>
  )
}
