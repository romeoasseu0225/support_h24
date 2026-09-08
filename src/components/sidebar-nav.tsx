'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Building2,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  BellRing,
  BookOpen,
  Scale,
  Users,
  RadioTower,
  UserCircle,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const ICONS = {
  dashboard: LayoutDashboard,
  relances: BellRing,
  clients: Building2,
  blocages: ShieldAlert,
  alertes: RadioTower,
  rentabilite: Scale,
  guide: BookOpen,
  equipe: Users,
  profil: UserCircle,
  reglages: Settings,
} as const

export type NavItem = {
  href: string
  label: string
  icon: keyof typeof ICONS
  badge?: number
}

export function SidebarNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname()

  return (
    <nav data-tour="nav.principale" className="space-y-0.5">
      {items.map((item) => {
        const Icon = ICONS[item.icon]
        const active =
          item.href === '/'
            ? pathname === '/'
            : pathname === item.href || pathname.startsWith(`${item.href}/`)

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-primary-soft text-primary'
                : 'text-muted hover:bg-subtle hover:text-ink',
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.badge ? (
              <span
                className={cn(
                  'rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                  active ? 'bg-primary text-white' : 'bg-danger text-white',
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
