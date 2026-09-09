import { requireUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { ROLE_LABELS } from '@/lib/constants'
import { formatDateTime, initials } from '@/lib/utils'
import { Card, CardHeader, PageHeader } from '@/components/ui'
import { NameForm } from './name-form'
import { PasswordForm } from './password-form'
import { PushToggle } from './push-toggle'

export const metadata = { title: 'Mon compte — SupportH24' }

export default async function ProfilPage() {
  const user = await requireUser()

  const sessions = await db.session.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, userAgent: true, createdAt: true },
  })

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader
        title="Mon compte"
        description="Mot de passe, notifications et sessions ouvertes."
      />

      <Card>
        <div className="flex items-center gap-3 px-5 py-4">
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
            style={{ backgroundColor: user.avatarColor }}
            aria-hidden
          >
            {initials(user.name)}
          </span>
          <div className="min-w-0">
            <p className="font-medium text-ink">{user.name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
            <p className="mt-0.5 text-xs text-muted">
              {ROLE_LABELS[user.role]}
            </p>
          </div>
        </div>

        {/* L'adresse et le rôle ne s'éditent pas ici : la première est
            l'identifiant de connexion, le second relève d'un administrateur.
            Seul le nom, qui n'est qu'un affichage, appartient à son porteur. */}
        <NameForm current={user.name} />
      </Card>

      <div data-tour="profil.motdepasse">
        <PasswordForm />
      </div>

      <div data-tour="profil.notifications">
        <PushToggle />
      </div>

      <Card data-tour="profil.sessions">
        <CardHeader
          title="Sessions ouvertes"
          description={`${sessions.length} session${sessions.length > 1 ? 's' : ''} active${sessions.length > 1 ? 's' : ''}. Changer de mot de passe ferme toutes les autres.`}
        />
        <ul className="divide-y divide-border">
          {sessions.map((session) => (
            <li key={session.id} className="px-5 py-3 text-sm">
              <p className="truncate text-ink">
                {session.userAgent ?? 'Appareil inconnu'}
              </p>
              <p className="text-xs text-muted">
                Ouverte le {formatDateTime(session.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
