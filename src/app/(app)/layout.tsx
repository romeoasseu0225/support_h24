import type { ReactNode } from 'react'
import { LogOut } from 'lucide-react'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { ROLE_LABELS, roleAtLeast } from '@/lib/constants'
import { initials } from '@/lib/utils'
import { SidebarNav, type NavItem } from '@/components/sidebar-nav'
import { VisiteGuidee } from '@/components/tour'
import { logout } from './actions'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser()
  // Tester le rang, pas l'égalité : un super administrateur est un
  // administrateur, et se verrait sinon privé de ses propres écrans.
  const isAdmin = roleAtLeast(user.role, 'ADMIN')

  // Le compteur de relances est la seule information qu'on veut voir en
  // permanence : c'est elle qui déclenche l'action.
  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)

  const openAlerts = await db.proactiveAlert.count({
    where: { status: 'NEW', detectedOn: { gte: startOfDay } },
  })

  const openTasks = await db.followUpTask.count({
    where: {
      status: { in: ['OPEN', 'ESCALATED'] },
      ...(isAdmin ? {} : { assigneeId: user.id }),
    },
  })

  const items: NavItem[] = [
    { href: '/', label: 'Tableau de bord', icon: 'dashboard' },
    { href: '/relances', label: 'Relances', icon: 'relances', badge: openTasks },
    { href: '/clients', label: 'Clients', icon: 'clients' },
    { href: '/alertes', label: 'Alertes', icon: 'alertes', badge: openAlerts },
    { href: '/blocages', label: 'Blocages', icon: 'blocages' },
    { href: '/profil', label: 'Mon compte', icon: 'profil' },
    // Ouvert à tous les rôles : c'est un support de formation, le réserver aux
    // administrateurs reviendrait à le cacher à ceux qu'il forme.
    { href: '/guide', label: 'Guide', icon: 'guide' },
  ]

  if (isAdmin) {
    items.push({ href: '/rentabilite', label: 'Rentabilité', icon: 'rentabilite' })
    items.push({ href: '/equipe', label: 'Équipe', icon: 'equipe' })
    items.push({ href: '/reglages', label: 'Réglages', icon: 'reglages' })
  }

  // Le moteur des visites enveloppe toute la zone applicative : il doit
  // survivre aux changements de page, sans quoi une visite lancée depuis le
  // guide s'interromprait à l'arrivée sur la page qu'elle décrit.
  return (
    <VisiteGuidee>
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-border bg-surface print:hidden">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-[11px] font-bold tracking-tight text-white">
            H24
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-ink">SupportH24</p>
            <p className="text-xs text-muted">Suivi des intégrations</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3">
          <SidebarNav items={items} />
        </div>

        <div className="border-t border-border p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
              style={{ backgroundColor: user.avatarColor }}
              aria-hidden
            >
              {initials(user.name)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-medium text-ink">{user.name}</p>
              <p className="truncate text-xs text-muted">
                {ROLE_LABELS[user.role]}
              </p>
            </div>
            <form action={logout}>
              <button
                type="submit"
                title="Se déconnecter"
                aria-label="Se déconnecter"
                className="rounded-md p-1.5 text-faint transition-colors hover:bg-subtle hover:text-ink"
              >
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-8 py-7 print:p-0">{children}</main>
    </div>
    </VisiteGuidee>
  )
}
