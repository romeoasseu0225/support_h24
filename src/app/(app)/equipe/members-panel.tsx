'use client'

import { useActionState, useState, useTransition } from 'react'
import type { Role } from '@prisma/client'
import {
  AlertCircle,
  Check,
  KeyRound,
  LoaderCircle,
  UserPlus,
  UserX,
} from 'lucide-react'
import { DeleteUser } from './delete-user'
import { ROLE_LABELS, roleAtLeast } from '@/lib/constants'
import { initials } from '@/lib/utils'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
} from '@/components/ui'
import {
  createUser,
  resetUserPassword,
  setSlackUserId,
  toggleUserActive,
  updateUserRole,
  type TeamState,
} from './actions'

export type MemberRow = {
  id: string
  name: string
  email: string
  role: Role
  avatarColor: string
  isActive: boolean
  slackUserId: string | null
  createdAt: Date
  _count: { ownedClients: number }
  groups: {
    isLead: boolean
    group: { id: string; name: string; color: string }
  }[]
}

export function MembersPanel({
  users,
  currentUserId,
}: {
  users: MemberRow[]
  currentUserId: string
}) {
  const [createState, createAction, creating] = useActionState<
    TeamState,
    FormData
  >(createUser, {})
  const [rowState, setRowState] = useState<TeamState>({})
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)

  const feedback = rowState.error || rowState.success ? rowState : createState

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Membres"
          description="Un compte désactivé perd immédiatement ses sessions ouvertes."
          action={
            <Button variant="secondary" onClick={() => setOpen((v) => !v)}>
              <UserPlus className="size-4" />
              Ajouter un membre
            </Button>
          }
        />

        {open ? (
          <form
            action={createAction}
            className="space-y-4 border-b border-border bg-subtle px-5 py-4"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Nom complet">
                <Input name="name" required placeholder="Awa Diallo" />
              </Field>
              <Field label="Adresse e-mail">
                <Input
                  name="email"
                  type="email"
                  required
                  placeholder="awa.diallo@bpay.com"
                />
              </Field>
              <Field label="Rôle">
                <Select name="role" defaultValue="SUPPORT">
                  {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <p className="text-xs text-muted">
              Le mot de passe est généré et affiché une seule fois — il n’existe
              ensuite qu’en version hachée. Transmettez-le par un canal sûr.
            </p>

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
                Créer le compte
              </Button>
            </div>
          </form>
        ) : null}

        <Feedback state={feedback} />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead>
              <tr className="border-b border-border bg-subtle text-left">
                <Th>Membre</Th>
                <Th>Rôle</Th>
                <Th>ID Slack</Th>
                <Th>Groupes</Th>
                <Th>Dossiers</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((user) => (
                <tr
                  key={user.id}
                  className={user.isActive ? '' : 'bg-subtle/60 opacity-70'}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                        style={{ backgroundColor: user.avatarColor }}
                        aria-hidden
                      >
                        {initials(user.name)}
                      </span>
                      <div className="min-w-0 leading-tight">
                        <p className="truncate font-medium text-ink">
                          {user.name}
                          {user.id === currentUserId ? (
                            <span className="ml-1.5 text-xs text-muted">
                              (vous)
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {user.email}
                        </p>
                      </div>
                    </div>
                    {!user.isActive ? (
                      <Badge className="mt-1.5">Désactivé</Badge>
                    ) : null}
                  </td>

                  <td className="px-4 py-3">
                    <Select
                      value={user.role}
                      disabled={pending}
                      className="w-auto py-1 text-xs"
                      aria-label={`Rôle de ${user.name}`}
                      onChange={(event) => {
                        const role = event.target.value
                        start(async () => {
                          setRowState(await updateUserRole(user.id, role))
                        })
                      }}
                    >
                      {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABELS[role]}
                        </option>
                      ))}
                    </Select>
                  </td>

                  <td className="px-4 py-3">
                    <Input
                      defaultValue={user.slackUserId ?? ''}
                      placeholder="U01ABC…"
                      disabled={pending}
                      aria-label={`Identifiant Slack de ${user.name}`}
                      className="w-32 py-1 font-mono text-xs"
                      onBlur={(event) => {
                        const value = event.target.value
                        if (value === (user.slackUserId ?? '')) return
                        start(async () => {
                          setRowState(await setSlackUserId(user.id, value))
                        })
                      }}
                    />
                    {roleAtLeast(user.role, 'ADMIN') && !user.slackUserId ? (
                      <span className="mt-1 block text-xs text-warn">
                        Non mentionné dans les alertes
                      </span>
                    ) : null}
                  </td>

                  <td className="px-4 py-3">
                    {user.groups.length === 0 ? (
                      <span className="text-faint">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {user.groups.map(({ group, isLead }) => (
                          <span
                            key={group.id}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-white"
                            style={{ backgroundColor: group.color }}
                          >
                            {group.name}
                            {isLead ? ' ★' : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3 tabular-nums text-muted">
                    {user._count.ownedClients}
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <IconButton
                        title="Réinitialiser le mot de passe"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            setRowState(await resetUserPassword(user.id))
                          })
                        }
                      >
                        <KeyRound className="size-4" />
                      </IconButton>
                      <IconButton
                        title={
                          user.isActive
                            ? 'Désactiver le compte'
                            : 'Réactiver le compte'
                        }
                        disabled={pending || user.id === currentUserId}
                        onClick={() =>
                          start(async () => {
                            setRowState(await toggleUserActive(user.id))
                          })
                        }
                      >
                        {user.isActive ? (
                          <UserX className="size-4" />
                        ) : (
                          <Check className="size-4" />
                        )}
                      </IconButton>
                      {/* Seulement sur un compte deja desactive : la
                          desactivation reste le geste normal, et proposer les
                          deux cote a cote inviterait a confondre « cette
                          personne est partie » et « effacer sa trace ». */}
                      {!user.isActive && user.id !== currentUserId ? (
                        <DeleteUser
                          userId={user.id}
                          userName={user.name}
                          onDone={setRowState}
                        />
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

function Th({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <th
      className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted ${className}`}
    >
      {children}
    </th>
  )
}

function IconButton({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="rounded-md p-1.5 text-faint transition-colors hover:bg-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}

export function Feedback({ state }: { state: TeamState }) {
  if (state.error) {
    return (
      <p
        role="alert"
        className="flex items-start gap-2 border-b border-border bg-danger-soft px-5 py-3 text-sm text-danger"
      >
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        {state.error}
      </p>
    )
  }

  if (!state.success) return null

  return (
    <div className="border-b border-border bg-success-soft px-5 py-3">
      <p role="status" className="flex items-start gap-2 text-sm text-success">
        <Check className="mt-0.5 size-4 shrink-0" />
        {state.success}
      </p>
      {/*
        Le mot de passe reste affiché même quand le courriel est parti : il
        n'est plus relisible ensuite, et un message qui n'arrive pas — filtre
        anti-spam, adresse mal saisie — laisserait sinon la personne sans accès
        et l'administrateur sans recours.

        Ce qui change, c'est ce qu'on en dit. Envoyé, il n'est qu'un filet ;
        non envoyé, c'est le seul exemplaire, et la raison de l'échec doit être
        lisible pour qu'on sache s'il faut corriger l'adresse ou le serveur.
      */}
      {state.generatedPassword ? (
        <div className="mt-2 rounded-lg bg-surface px-3 py-2">
          <p className="text-xs text-muted">
            {state.emailSent
              ? `Envoyé à ${state.generatedFor}. Copie affichée ici une seule fois :`
              : `Mot de passe pour ${state.generatedFor} — affiché une seule fois :`}
          </p>
          <code className="mt-1 block break-all font-mono text-sm font-semibold text-ink">
            {state.generatedPassword}
          </code>
          {state.emailSent === false ? (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-warn">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Courriel non envoyé{state.emailError ? ` — ${state.emailError}` : ''}.
                Transmettez ces accès vous-même.
              </span>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
