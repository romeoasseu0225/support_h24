import Link from 'next/link'
import { ArrowRight, CheckCircle2, ShieldAlert, Users } from 'lucide-react'
import { requireUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { listClients, portfolioStats } from '@/lib/queries'
import { PIPELINE_STAGES, STAGE_LABELS, roleAtLeast } from '@/lib/constants'
import { plural } from '@/lib/utils'
import { Badge, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui'
import { TaskRow } from '@/components/task-row'

export default async function DashboardPage() {
  const user = await requireUser()
  const isAdmin = roleAtLeast(user.role, 'ADMIN')

  const [stats, clients, tasks] = await Promise.all([
    portfolioStats(),
    listClients(),
    db.followUpTask.findMany({
      where: {
        status: { in: ['OPEN', 'ESCALATED'] },
        ...(isAdmin ? {} : { assigneeId: user.id }),
      },
      orderBy: [{ status: 'desc' }, { dueAt: 'asc' }],
      take: 8,
      include: {
        client: {
          select: {
            id: true,
            name: true,
            stage: true,
            claimedById: true,
            claimedBy: { select: { name: true } },
          },
        },
        assignee: { select: { name: true } },
      },
    }),
  ])

  const atRisk = clients
    .filter((c) => c.risk.level !== 'LOW')
    .sort((a, b) => b.risk.score - a.risk.score)
    .slice(0, 6)

  const stageCounts = new Map(stats.byStage.map((s) => [s.stage, s.count]))
  const pipelineTotal = PIPELINE_STAGES.reduce(
    (sum, stage) => sum + (stageCounts.get(stage) ?? 0),
    0,
  )

  return (
    <>
      <PageHeader
        title={`Bonjour ${user.name.split(' ')[0]}`}
        description="Ce qui demande votre attention aujourd'hui."
      />

      <div data-tour="tdb.chiffres" className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Clients suivis"
          value={stats.activeClients}
          icon={<Users className="size-4" />}
        />
        <Stat
          label="Relances en attente"
          value={stats.overdueTasks}
          tone={stats.overdueTasks > 0 ? 'danger' : 'success'}
        />
        <Stat
          label="Blocages ouverts"
          value={stats.openBlockers}
          tone={stats.openBlockers > 0 ? 'warn' : 'success'}
          icon={<ShieldAlert className="size-4" />}
        />
        <Stat
          label="Satisfaction moyenne"
          value={
            stats.averageSatisfaction
              ? `${stats.averageSatisfaction.toFixed(1)} / 5`
              : '—'
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card data-tour="tdb.relances" className="lg:col-span-2">
          <CardHeader
            title="Relances à traiter"
            description={
              isAdmin
                ? "Toutes les relances ouvertes de l'équipe."
                : 'Les clients qui vous sont assignés et qui attendent.'
            }
            action={
              <Link
                href="/relances"
                className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Tout voir <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          {tasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="size-8" />}
              title="Aucune relance en attente"
              description="Tous les clients suivis ont été contactés dans les délais."
            />
          ) : (
            <ul className="divide-y divide-border">
              {tasks.map((task) => (
                <TaskRow key={task.id} task={task} viewer={user} />
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card data-tour="tdb.risque">
            <CardHeader
              title="Portefeuille à risque"
              description="Silence, satisfaction et blocages combinés."
            />
            {atRisk.length === 0 ? (
              <EmptyState
                title="Rien à signaler"
                description="Aucun client ne présente de signal de décrochage."
              />
            ) : (
              <ul className="divide-y divide-border">
                {atRisk.map((client) => (
                  <li key={client.id}>
                    <Link
                      href={`/clients/${client.id}`}
                      className="flex items-start gap-3 px-5 py-3 transition-colors hover:bg-subtle"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          {client.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {client.risk.reasons[0] ??
                            STAGE_LABELS[client.stage]}
                        </p>
                      </div>
                      <Badge
                        tone={client.risk.level === 'HIGH' ? 'danger' : 'warn'}
                      >
                        {client.risk.score}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card data-tour="tdb.tunnel">
            <CardHeader
              title="Tunnel d'intégration"
              description={`${pipelineTotal} ${plural(pipelineTotal, 'client')} en cours`}
            />
            <div className="space-y-2.5 px-5 py-4">
              {PIPELINE_STAGES.map((stage) => {
                const count = stageCounts.get(stage) ?? 0
                const ratio = pipelineTotal > 0 ? count / pipelineTotal : 0
                return (
                  <div key={stage}>
                    <div className="mb-1 flex items-baseline justify-between gap-2">
                      <span className="text-xs text-muted">
                        {STAGE_LABELS[stage]}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-ink">
                        {count}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.round(ratio * 100)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}

function Stat({
  label,
  value,
  tone = 'neutral',
  icon,
}: {
  label: string
  value: number | string
  tone?: 'neutral' | 'success' | 'warn' | 'danger'
  icon?: React.ReactNode
}) {
  const toneClass = {
    neutral: 'text-ink',
    success: 'text-success',
    warn: 'text-warn',
    danger: 'text-danger',
  }[tone]

  return (
    <Card className="px-5 py-4">
      <div className="flex items-center gap-1.5 text-muted">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${toneClass}`}>
        {value}
      </p>
    </Card>
  )
}
