'use client'

import { useActionState, useState, useTransition } from 'react'
import { LoaderCircle, Plus, Star, Trash2, UserMinus, Users } from 'lucide-react'
import { initials } from '@/lib/utils'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Select,
  Textarea,
} from '@/components/ui'
import {
  addGroupMember,
  createGroup,
  deleteGroup,
  removeGroupMember,
  setGroupLead,
  type TeamState,
} from './actions'
import { Feedback } from './members-panel'

const PALETTE = [
  '#2e6f52',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
]

export type GroupRow = {
  id: string
  name: string
  description: string | null
  color: string
  members: {
    isLead: boolean
    user: {
      id: string
      name: string
      email: string
      avatarColor: string
      isActive: boolean
    }
  }[]
  _count: { clients: number }
}

export function GroupsPanel({
  groups,
  users,
}: {
  groups: GroupRow[]
  users: { id: string; name: string; email: string; avatarColor: string }[]
}) {
  const [createState, createAction, creating] = useActionState<
    TeamState,
    FormData
  >(createGroup, {})
  const [rowState, setRowState] = useState<TeamState>({})
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)

  const feedback = rowState.error || rowState.success ? rowState : createState

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Groupes"
          description="Une équipe responsable d'un ensemble de dossiers. Le référent reçoit les relances escaladées."
          action={
            <Button variant="secondary" onClick={() => setOpen((v) => !v)}>
              <Plus className="size-4" />
              Nouveau groupe
            </Button>
          }
        />

        {open ? (
          <form
            action={createAction}
            className="space-y-4 border-b border-border bg-subtle px-5 py-4"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Nom du groupe">
                <Input name="name" required placeholder="Support Intégration" />
              </Field>
              <Field label="Couleur">
                <Select name="color" defaultValue={PALETTE[0]}>
                  {PALETTE.map((color) => (
                    <option key={color} value={color}>
                      {color}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Description">
                <Input name="description" placeholder="Facultatif" />
              </Field>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setOpen(false)}
              >
                Annuler
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : null}
                Créer le groupe
              </Button>
            </div>
          </form>
        ) : null}

        <Feedback state={feedback} />

        {groups.length === 0 ? (
          <EmptyState
            icon={<Users className="size-8" />}
            title="Aucun groupe"
            description="Créez un groupe pour répartir les dossiers et définir vers qui remontent les relances non traitées."
          />
        ) : null}
      </Card>

      {groups.map((group) => (
        <GroupCard
          key={group.id}
          group={group}
          users={users}
          pending={pending}
          run={(action) => start(async () => setRowState(await action()))}
        />
      ))}
    </div>
  )
}

function GroupCard({
  group,
  users,
  pending,
  run,
}: {
  group: GroupRow
  users: { id: string; name: string; email: string; avatarColor: string }[]
  pending: boolean
  run: (action: () => Promise<TeamState>) => void
}) {
  const memberIds = new Set(group.members.map((m) => m.user.id))
  const available = users.filter((user) => !memberIds.has(user.id))

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: group.color }}
              aria-hidden
            />
            {group.name}
          </span>
        }
        description={
          group.description ??
          `${group.members.length} membre${group.members.length > 1 ? 's' : ''} · ${group._count.clients} dossier${group._count.clients > 1 ? 's' : ''}`
        }
        action={
          <button
            type="button"
            title="Supprimer le groupe"
            aria-label={`Supprimer le groupe ${group.name}`}
            disabled={pending}
            onClick={() => run(() => deleteGroup(group.id))}
            className="rounded-md p-1.5 text-faint transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-40"
          >
            <Trash2 className="size-4" />
          </button>
        }
      />

      {group.members.length > 0 ? (
        <ul className="divide-y divide-border">
          {group.members.map(({ user, isLead }) => (
            <li
              key={user.id}
              className="flex items-center gap-3 px-5 py-2.5"
            >
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                style={{ backgroundColor: user.avatarColor }}
                aria-hidden
              >
                {initials(user.name)}
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-medium text-ink">
                  {user.name}
                  {!user.isActive ? (
                    <span className="ml-1.5 text-xs text-muted">(désactivé)</span>
                  ) : null}
                </p>
                <p className="truncate text-xs text-muted">{user.email}</p>
              </div>

              {isLead ? <Badge tone="primary">Référent</Badge> : null}

              <button
                type="button"
                title={isLead ? 'Retirer le rôle de référent' : 'Désigner référent'}
                aria-label={
                  isLead ? 'Retirer le rôle de référent' : 'Désigner référent'
                }
                disabled={pending}
                onClick={() => run(() => setGroupLead(group.id, user.id))}
                className={`rounded-md p-1.5 transition-colors hover:bg-subtle disabled:opacity-40 ${
                  isLead ? 'text-primary' : 'text-faint hover:text-ink'
                }`}
              >
                <Star className="size-4" fill={isLead ? 'currentColor' : 'none'} />
              </button>

              <button
                type="button"
                title="Retirer du groupe"
                aria-label={`Retirer ${user.name} du groupe`}
                disabled={pending}
                onClick={() => run(() => removeGroupMember(group.id, user.id))}
                className="rounded-md p-1.5 text-faint transition-colors hover:bg-subtle hover:text-ink disabled:opacity-40"
              >
                <UserMinus className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-muted">
          Aucun membre. Sans référent, les relances de ce groupe remontent à un
          administrateur.
        </p>
      )}

      {available.length > 0 ? (
        <div className="border-t border-border px-5 py-3">
          <Select
            value=""
            disabled={pending}
            aria-label={`Ajouter un membre à ${group.name}`}
            className="w-auto py-1 text-xs"
            onChange={(event) => {
              const userId = event.target.value
              if (userId) run(() => addGroupMember(group.id, userId))
            }}
          >
            <option value="">+ Ajouter un membre…</option>
            {available.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
    </Card>
  )
}
