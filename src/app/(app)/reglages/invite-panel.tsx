'use client'

/**
 * Invitation de collègues par leur seule adresse, à la manière de Slack.
 *
 * Le panneau vit sous la configuration du serveur d'envoi, et non sur l'écran
 * Équipe, parce qu'il en dépend : sans SMTP, inviter reviendrait à créer des
 * comptes dont personne ne recevrait les accès. La proximité rend cette
 * dépendance visible plutôt que devinée.
 *
 * L'écran Équipe garde la création unitaire, qui demande un nom explicite. Les
 * deux voies coexistent sans se recouvrir : ici on ouvre l'outil à dix
 * personnes d'un coup, là on crée un compte précis.
 */

import { useActionState } from 'react'
import { AlertCircle, Check, Mail, UserPlus } from 'lucide-react'
import { Button, Card, CardHeader, Field, Select, Textarea } from '@/components/ui'
import { inviteByEmail, type InviteState } from './actions'

export function InvitePanel({ smtpReady }: { smtpReady: boolean }) {
  const [state, formAction, pending] = useActionState<InviteState, FormData>(
    inviteByEmail,
    {},
  )

  const envoyes = state.invites?.filter((i) => i.envoye) ?? []
  const echoues = state.invites?.filter((i) => !i.envoye) ?? []

  return (
    <Card>
      <CardHeader
        title="Inviter des collègues"
        description="Collez leurs adresses : un compte est créé pour chacun, et ses accès lui sont envoyés."
      />

      <form action={formAction} className="space-y-4 px-5 pb-5">
        <Field
          label="Adresses"
          hint="Une par ligne, ou séparées par des virgules. La forme « Awa Traoré <awa@bpay.com> » est acceptée : le nom fourni est alors conservé."
        >
          <Textarea
            name="emails"
            rows={4}
            required
            placeholder={'jean.dupont@bpay.com\nmarie@bpay.com'}
          />
        </Field>

        <Field
          label="Rôle attribué"
          hint="Le même pour toutes les adresses de cet envoi. Il se change ensuite depuis l’écran Équipe."
        >
          <Select name="role" defaultValue="SUPPORT">
            <option value="VIEWER">Lecture seule</option>
            <option value="SUPPORT">Support</option>
            <option value="ADMIN">Administrateur</option>
          </Select>
        </Field>

        {/*
          Le bouton reste actif sans SMTP, et l'action refuse en expliquant
          pourquoi. Un bouton désactivé sans motif laisse chercher ce qui
          manque ; ici le message nomme le réglage, juste au-dessus.
        */}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            <UserPlus className="size-4" />
            {pending ? 'Envoi en cours…' : 'Envoyer les invitations'}
          </Button>
          {!smtpReady ? (
            <span className="flex items-center gap-1.5 text-xs text-warn">
              <AlertCircle className="size-3.5" />
              Serveur d’envoi non configuré
            </span>
          ) : null}
        </div>

        {state.error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.error}
          </p>
        ) : null}

        {/*
          Compte-rendu adresse par adresse. Un total ne suffirait pas : sur dix
          adresses collées, savoir que « 7 sont parties » n'aide en rien à
          traiter les trois autres.
        */}
        {envoyes.length > 0 ? (
          <Bloc
            ton="success"
            icone={<Check className="mt-0.5 size-4 shrink-0" />}
            titre={`${envoyes.length} invitation${envoyes.length > 1 ? 's' : ''} envoyée${envoyes.length > 1 ? 's' : ''}`}
          >
            <ul className="mt-1 space-y-0.5">
              {envoyes.map((i) => (
                <li key={i.email}>
                  {i.email} — compte créé au nom de « {i.name} »
                </li>
              ))}
            </ul>
          </Bloc>
        ) : null}

        {echoues.length > 0 ? (
          <Bloc
            ton="warn"
            icone={<Mail className="mt-0.5 size-4 shrink-0" />}
            titre={`${echoues.length} compte${echoues.length > 1 ? 's créés' : ' créé'}, courriel non parti`}
          >
            <p className="mt-1">
              Transmettez ces accès vous-même : ils ne seront plus affichés.
            </p>
            <ul className="mt-1.5 space-y-1">
              {echoues.map((i) => (
                <li key={i.email} className="rounded-md bg-surface px-2 py-1.5">
                  <span className="font-medium">{i.email}</span>
                  <code className="ml-2 break-all font-mono text-xs font-semibold text-ink">
                    {i.motDePasse}
                  </code>
                  {i.raison ? (
                    <span className="block text-xs text-muted">{i.raison}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Bloc>
        ) : null}

        {state.existants && state.existants.length > 0 ? (
          <Bloc
            ton="neutral"
            icone={<AlertCircle className="mt-0.5 size-4 shrink-0" />}
            titre={`${state.existants.length} adresse${state.existants.length > 1 ? 's déjà connues' : ' déjà connue'}`}
          >
            <p className="mt-1">
              Aucun compte recréé, aucun mot de passe changé :{' '}
              {state.existants.join(', ')}. Pour réinitialiser un accès, passez
              par l’écran Équipe.
            </p>
          </Bloc>
        ) : null}

        {state.invalides && state.invalides.length > 0 ? (
          <Bloc
            ton="warn"
            icone={<AlertCircle className="mt-0.5 size-4 shrink-0" />}
            titre={`${state.invalides.length} entrée${state.invalides.length > 1 ? 's illisibles' : ' illisible'}`}
          >
            {/* Rendues telles quelles : c'est ainsi qu'on retrouve la faute. */}
            <p className="mt-1 break-all">{state.invalides.join(' · ')}</p>
          </Bloc>
        ) : null}
      </form>
    </Card>
  )
}

const TONS = {
  success: 'bg-success-soft text-success',
  warn: 'bg-warn-soft text-warn',
  neutral: 'bg-subtle text-muted',
} as const

function Bloc({
  ton,
  icone,
  titre,
  children,
}: {
  ton: keyof typeof TONS
  icone: React.ReactNode
  titre: string
  children: React.ReactNode
}) {
  return (
    <div className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${TONS[ton]}`}>
      {icone}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{titre}</p>
        {children}
      </div>
    </div>
  )
}
