import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { db } from '@/lib/db'
import { PageHeader } from '@/components/ui'
import { MembersPanel } from './members-panel'
import { GroupsPanel } from './groups-panel'

export const metadata = { title: 'Équipe — SupportH24' }

const TABS = [
  { key: 'membres', label: 'Membres' },
  { key: 'groupes', label: 'Groupes' },
] as const

export default async function EquipePage({ searchParams }: PageProps<'/equipe'>) {
  const admin = await requireRole('ADMIN')
  const params = await searchParams
  const tab = params.onglet === 'groupes' ? 'groupes' : 'membres'

  const [users, groups] = await Promise.all([
    db.user.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarColor: true,
        isActive: true,
        slackUserId: true,
        createdAt: true,
        _count: { select: { ownedClients: true } },
        groups: {
          select: {
            isLead: true,
            group: { select: { id: true, name: true, color: true } },
          },
        },
      },
    }),
    db.userGroup.findMany({
      orderBy: { name: 'asc' },
      include: {
        members: {
          orderBy: [{ isLead: 'desc' }, { addedAt: 'asc' }],
          select: {
            isLead: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatarColor: true,
                isActive: true,
              },
            },
          },
        },
        _count: { select: { clients: true } },
      },
    }),
  ])

  return (
    <>
      <PageHeader
        title="Équipe"
        description="Comptes, rôles et groupes de travail."
      />

      <nav data-tour="equipe.onglets" className="mb-5 flex gap-1 border-b border-border">
        {TABS.map((item) => {
          const active = tab === item.key
          return (
            <Link
              key={item.key}
              href={`/equipe?onglet=${item.key}`}
              aria-current={active ? 'page' : undefined}
              className={`-mb-px border-b-2 px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {item.label}
              <span className="ml-1.5 text-xs text-faint">
                {item.key === 'membres' ? users.length : groups.length}
              </span>
            </Link>
          )
        })}
      </nav>

      <div data-tour="equipe.panneau">
      {tab === 'membres' ? (
        <MembersPanel users={users} currentUserId={admin.id} />
      ) : (
        <GroupsPanel
          groups={groups}
          users={users
            .filter((user) => user.isActive)
            .map((user) => ({
              id: user.id,
              name: user.name,
              email: user.email,
              avatarColor: user.avatarColor,
            }))}
        />
      )}
      </div>
    </>
  )
}
