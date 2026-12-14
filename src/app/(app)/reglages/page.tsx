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
import { InvitePanel } from './invite-panel'
import { EmailSettings } from './email-settings'
import type { EmailConfig } from '@/lib/channels/email'
import { DEFAULT_EMAIL_PREFS } from '@/lib/channels/email'
import { getAiStatus } from '@/lib/ai/settings'
import { getBpayConnectionSummary } from '@/lib/bpay/settings'
import { BpaySettings } from './bpay-settings'

export const metadata = { title: 'Réglages — SupportH24' }

export default async function ReglagesPage() {
  const admin = await requireRole('ADMIN')

  const [connection, mail, ai, bpay] = await Promise.all([
    db.channelConnection.findUnique({ where: { type: 'SLACK' } }),
    db.channelConnection.findUnique({ where: { type: 'EMAIL' } }),
    getAiStatus(),
    getBpayConnectionSummary(),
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

  const mailConfig = (mail?.config ?? null) as EmailConfig | null
  let mailPasswordSet = false
  if (mail) {
    try {
      mailPasswordSet = Boolean(
        (JSON.parse(decryptSecret(mail.credentials)) as { password?: string })
          .password,
      )
    } catch {
      mailPasswordSet = false
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        title="Réglages"
        description="Canaux de notification et paramètres de l'espace de travail."
      />

      <div data-tour="reglages.ia">
        <AiSettings
          keyPresent={ai.keyPresent}
          enabled={ai.enabled}
          canToggle={admin.role === 'SUPER_ADMIN'}
          updatedAt={ai.updatedAt}
          updatedBy={ai.updatedBy}
        />
      </div>

      <div data-tour="reglages.bpay">
        <BpaySettings
          canEdit={admin.role === 'SUPER_ADMIN'}
          connected={Boolean(bpay)}
          host={bpay?.host ?? ''}
          port={bpay?.port ?? 3306}
          user={bpay?.user ?? ''}
          database={bpay?.database ?? 'bpay_bd'}
          ssl={bpay?.ssl ?? 'strict'}
          passwordSet={bpay?.passwordSet ?? false}
          updatedAt={bpay?.updatedAt ?? null}
          updatedBy={bpay?.updatedBy ?? null}
        />
      </div>

      <div data-tour="reglages.email">
        <EmailSettings
          connected={Boolean(mail)}
          active={mail?.status === 'ACTIVE'}
          host={mailConfig?.host ?? ''}
          port={mailConfig?.port ?? 587}
          secure={mailConfig?.secure ?? false}
          user={mailConfig?.user ?? ''}
          passwordSet={mailPasswordSet}
          fromName={mailConfig?.fromName ?? 'SupportH24'}
          fromAddress={mailConfig?.fromAddress ?? ''}
          recipients={mailConfig?.recipients ?? []}
          alerts={mailConfig?.alerts ?? DEFAULT_EMAIL_PREFS}
          lastError={mail?.lastError ?? null}
          lastUsedAt={mail?.lastUsedAt ?? null}
        />
      </div>

      {/* Sous la configuration du serveur d'envoi, dont ce panneau dépend :
          sans SMTP, inviter créerait des comptes dont personne ne recevrait les
          accès. La proximité rend la dépendance visible plutôt que devinée. */}
      <div data-tour="reglages.invitations">
        {/* `ACTIVE`, et non la simple existence de l'enregistrement : un canal
            désactivé laisse une ligne en base, et `getEmailConfig` — que
            l'action interroge — ne rend que le canal actif. Tester l'existence
            faisait annoncer « prêt » à un panneau dont l'envoi allait être
            refusé. */}
        <InvitePanel smtpReady={mail?.status === 'ACTIVE'} />
      </div>

      <div data-tour="reglages.slack">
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
    </div>
  )
}
