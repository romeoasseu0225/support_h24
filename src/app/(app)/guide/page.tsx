import { BookOpen, Clock, FileText } from 'lucide-react'
import { requireUser } from '@/lib/auth'
import { roleAtLeast } from '@/lib/constants'
import {
  GUIDE_SUBTITLE,
  GUIDE_TITLE,
  GUIDE_VERSION,
  guideFor,
  minutesOf,
  sectionsOf,
} from '@/lib/guide/content'
import { PageHeader } from '@/components/ui'
import { GuideView } from './guide-view'

export const metadata = { title: 'Guide — SupportH24' }

/**
 * Le guide est ouvert à tous les rôles, y compris en lecture seule : c'est un
 * support de formation, et le réserver aux administrateurs reviendrait à le
 * cacher à ceux qu'il forme.
 *
 * Seules les sections marquées « super » sont réservées. Le filtrage est fait
 * ici, côté serveur : une section retirée n'est pas envoyée au navigateur, elle
 * n'y est pas simplement cachée.
 */
export default async function GuidePage() {
  const user = await requireUser()
  const canSeeRestricted = roleAtLeast(user.role, 'SUPER_ADMIN')

  const guide = guideFor(canSeeRestricted)
  const sections = sectionsOf(guide)
  const minutes = minutesOf(guide)

  return (
    <>
      <PageHeader
        title="Guide de formation"
        description={GUIDE_SUBTITLE}
      />

      {/* Page de garde : ce que le lecteur va apprendre, avant d'entrer dedans.
          Elle sert aussi de première page au PDF. */}
      <div className="mb-8 rounded-xl border border-border bg-surface px-6 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-primary">
              <BookOpen className="size-4" />
              {GUIDE_TITLE}
            </p>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
              Ce guide couvre l’outil de bout en bout : comprendre à quoi il
              sert, tenir son portefeuille au quotidien, se servir de l’import
              WhatsApp et de la détection proactive, lire la balance financière,
              et administrer l’espace. Chaque section indique à qui elle
              s’adresse et combien de temps elle demande.
            </p>
          </div>

          <dl className="flex shrink-0 gap-6">
            <div>
              <dt className="text-[10px] font-semibold tracking-wide text-faint uppercase">
                Sections
              </dt>
              <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                {sections.length}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold tracking-wide text-faint uppercase">
                Lecture
              </dt>
              <dd className="mt-0.5 flex items-baseline gap-1 text-xl font-semibold text-ink tabular-nums">
                {minutes}
                <span className="text-xs font-normal text-muted">min</span>
              </dd>
            </div>
          </dl>
        </div>

        <ol className="mt-5 grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
          {guide.map((part, index) => (
            <li key={part.id}>
              <p className="flex items-baseline gap-1.5 text-sm font-medium text-ink">
                <span className="text-xs text-faint tabular-nums">
                  {index + 1}.
                </span>
                {part.title}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                {part.goal}
              </p>
            </li>
          ))}
        </ol>

        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-faint">
          <span className="flex items-center gap-1">
            <FileText className="size-3" />
            {GUIDE_VERSION}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="size-3" />
            Un PDF imprimable est disponible depuis le bouton du sommaire.
          </span>
        </p>
      </div>

      <GuideView canSeeRestricted={canSeeRestricted} />
    </>
  )
}
