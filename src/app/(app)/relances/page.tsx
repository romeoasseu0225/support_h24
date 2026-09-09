import { CheckCircle2 } from 'lucide-react'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { plural } from '@/lib/utils'
import { Card, CardHeader, EmptyState, PageHeader } from '@/components/ui'
import { TaskRow } from '@/components/task-row'
import { SweepButton } from './sweep-button'

export const metadata = { title: 'Relances — SupportH24' }

export default async function RelancesPage() {
  const user = await requireUser()

  // Le balayage ne tourne plus au rendu : il écrit en base et faisait attendre
  // l'utilisateur à chaque affichage. Il passe désormais par le planificateur
  // (POST /api/cron/scan) ou par le bouton ci-dessous.
  const [mine, others] = await Promise.all([
    db.followUpTask.findMany({
      where: { status: { in: ['OPEN', 'ESCALATED'] }, assigneeId: user.id },
      orderBy: [{ status: 'desc' }, { dueAt: 'asc' }],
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
    db.followUpTask.findMany({
      where: {
        status: { in: ['OPEN', 'ESCALATED'] },
        // `NOT: { assigneeId: user.id }` paraît équivalent et ne l'est pas.
        // En SQL, `NOT (NULL = 'x')` ne vaut pas « vrai » mais « inconnu » :
        // une relance sans responsable échappait aux DEUX listes, alors que la
        // pastille du menu la comptait. Cent relances annoncées, une page vide,
        // et aucune erreur nulle part — exactement ce que cette carte prétend
        // empêcher.
        OR: [{ assigneeId: null }, { assigneeId: { not: user.id } }],
      },
      orderBy: [{ status: 'desc' }, { dueAt: 'asc' }],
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

  return (
    <>
      <PageHeader
        title="Relances"
        description="Une relance ne se ferme qu'en enregistrant un contact réel avec le client."
        action={
          <span data-tour="relances.balayage">
            <SweepButton />
          </span>
        }
      />

      <div className="space-y-6">
        <Card data-tour="relances.miennes">
          <CardHeader
            title="À votre charge"
            description={
              mine.length > 0
                ? `${mine.length} ${plural(mine.length, 'client')} à recontacter`
                : undefined
            }
          />
          {mine.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="size-8" />}
              title="Vous êtes à jour"
              description="Aucun de vos clients n'a dépassé son délai de silence."
            />
          ) : (
            <ul className="divide-y divide-border">
              {mine.map((task) => (
                <TaskRow key={task.id} task={task} viewer={user} />
              ))}
            </ul>
          )}
        </Card>

        <Card data-tour="relances.equipe">
          <CardHeader
            title="Reste du portefeuille"
            description="Les relances des autres, et celles que personne ne porte encore. Visible de tous : une relance oubliée ne doit pas rester invisible."
          />
          {others.length === 0 ? (
            <EmptyState
              title="Rien en attente ailleurs"
              description="Le reste du portefeuille est à jour."
            />
          ) : (
            <ul className="divide-y divide-border">
              {others.map((task) => (
                <TaskRow key={task.id} task={task} viewer={user} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
