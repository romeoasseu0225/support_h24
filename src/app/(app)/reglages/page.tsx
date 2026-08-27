import { db } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { decryptSecret, maskSecret } from '@/lib/crypto'
import {
  DEFAULT_ALERT_PREFS,
  type SlackConfig,
} from '@/lib/channels/slack'
import { PageHeader } from '@/components/ui'
import { SlackSettings } from './slack-settings'

export const metadata = { title: 'Réglages — BPay Support' }

export default async function ReglagesPage() {
  await requireRole('ADMIN')

  const connection = await db.channelConnection.findUnique({
    where: { type: 'SLACK' },
  })

  const config = (connection?.config ?? null) as SlackConfig | null

  let tokenPreview: string | null = null
  if (connection) {
    try {
      const stored = JSON.parse(decryptSecret(connection.credentials)) as {
        webhookUrl?: string
        botToken?: string
      }
      const secret = stored.webhookUrl ?? stored.botToken
      tokenPreview = secret ? maskSecret(secret) : null
    } catch {
      tokenPreview = null
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Réglages"
        description="Canaux externes et paramètres de l'espace de travail."
      />

      <SlackSettings
        connected={Boolean(connection)}
        active={connection?.status === 'ACTIVE'}
        tokenPreview={tokenPreview}
        channelId={config?.channelId ?? ''}
        channelName={config?.channelName ?? ''}
        alerts={config?.alerts ?? DEFAULT_ALERT_PREFS}
        mentionMode={config?.mentionMode ?? 'ADMINS'}
        minSeverity={config?.minSeverity ?? 'MEDIUM'}
        lastError={connection?.lastError ?? null}
        lastUsedAt={connection?.lastUsedAt ?? null}
      />
    </div>
  )
}
