import { db } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { decryptSecret, maskSecret } from '@/lib/crypto'
import {
  DEFAULT_ALERT_PREFS,
  type SlackConfig,
} from '@/lib/channels/slack'
import { PageHeader } from '@/components/ui'
import { SlackSettings } from './slack-settings'
import { AiSettings } from './ai-settings'
import { getAiStatus } from '@/lib/ai/settings'

export const metadata = { title: 'Réglages — SupportH24' }

export default async function ReglagesPage() {
  const admin = await requireRole('ADMIN')

  const [connection, ai] = await Promise.all([
    db.channelConnection.findUnique({ where: { type: 'SLACK' } }),
    getAiStatus(),
  ])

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

      <AiSettings
        keyPresent={ai.keyPresent}
        enabled={ai.enabled}
        canToggle={admin.role === 'SUPER_ADMIN'}
        updatedAt={ai.updatedAt}
        updatedBy={ai.updatedBy}
      />

      <div className="mt-5" />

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
