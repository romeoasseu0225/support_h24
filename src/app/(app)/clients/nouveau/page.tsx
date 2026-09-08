import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { PageHeader } from '@/components/ui'
import { NewClientForm } from './new-client-form'

export const metadata = { title: 'Nouveau client — SupportH24' }

export default async function NewClientPage() {
  const user = await requireUser()

  const [owners, groups] = await Promise.all([
    db.user.findMany({
      where: { isActive: true, role: { in: ['ADMIN', 'SUPPORT'] } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    db.userGroup.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ])

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/clients"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" />
        Retour aux clients
      </Link>

      <PageHeader
        title="Nouveau dossier de suivi"
        description="La checklist d'intégration est créée automatiquement."
      />

      <div data-tour="client-nouveau.formulaire">
        <NewClientForm owners={owners} groups={groups} defaultOwnerId={user.id} />
      </div>
    </div>
  )
}
