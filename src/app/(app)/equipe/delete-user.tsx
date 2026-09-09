'use client'

/**
 * Suppression définitive d'un compte désactivé.
 *
 * La suppression n'est proposée QUE sur un compte déjà désactivé. La
 * désactivation a fermé les sessions et retiré la personne des écrans ; elle
 * laisse le temps de constater ce qui se détache. Dans la quasi-totalité des
 * cas elle suffit, et supprimer n'apporte rien.
 *
 * Le geste passe par une confirmation qui affiche des CHIFFRES, et non un
 * « êtes-vous sûr ? ». Le schéma détache les rattachements vivants sans bruit :
 * un client perd son responsable, une relance son assigné, et ni l'un ni
 * l'autre ne réapparaît dans la liste de quiconque. C'est ainsi qu'un
 * portefeuille devient orphelin sans que rien ne le signale — l'inverse de ce
 * qu'on veut d'une décision irréversible.
 */

import { useState, useTransition } from 'react'
import { AlertTriangle, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui'
import {
  deleteUser,
  userFootprint,
  type TeamState,
  type UserFootprint,
} from './actions'

export function DeleteUser({
  userId,
  userName,
  onDone,
}: {
  userId: string
  userName: string
  onDone: (state: TeamState) => void
}) {
  const [footprint, setFootprint] = useState<UserFootprint | null>(null)
  const [pending, start] = useTransition()

  if (!footprint) {
    return (
      <button
        type="button"
        title="Supprimer définitivement ce compte"
        aria-label={`Supprimer le compte de ${userName}`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            // L'empreinte est lue au moment du clic, non au rendu de la liste :
            // la calculer pour chaque ligne coûterait cinq comptages par
            // membre, alors qu'elle ne sert qu'une fois, ici.
            setFootprint(await userFootprint(userId))
          })
        }
        className="rounded-md p-1.5 text-faint transition-colors hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Trash2 className="size-4" />
      </button>
    )
  }

  const lignes = [
    [footprint.clients, 'client', 'perdra son responsable', 'perdront leur responsable'],
    [footprint.tasks, 'relance ouverte', 'deviendra non assignée', 'deviendront non assignées'],
    [footprint.blockers, 'blocage ouvert', 'perdra son assigné', 'perdront leur assigné'],
    [footprint.contacts, 'échange consigné', 'perdra son auteur', 'perdront leur auteur'],
    [footprint.groups, 'groupe', 'perdra ce membre', 'perdront ce membre'],
  ] as const

  const impacts = lignes.filter(([n]) => n > 0)

  return (
    <div className="w-72 rounded-lg border border-danger/30 bg-danger-soft p-3 text-left">
      <p className="flex items-start gap-1.5 text-sm font-medium text-danger">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        Supprimer {userName} ?
      </p>

      {impacts.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-xs text-danger">
          {impacts.map(([n, mot, seul, pluriel]) => (
            <li key={mot}>
              {n} {mot}
              {n > 1 ? 's' : ''} {n > 1 ? pluriel : seul}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-danger">
          Ce compte n’est rattaché à rien : sa suppression ne détache aucun
          dossier.
        </p>
      )}

      <p className="mt-2 text-xs text-muted">
        L’historique est conservé, mais sans son nom. Cette action est
        irréversible ; la désactivation, elle, se défait.
      </p>

      <div className="mt-3 flex gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setFootprint(null)}
          disabled={pending}
        >
          Annuler
        </Button>
        <Button
          type="button"
          variant="danger"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const state = await deleteUser(userId)
              setFootprint(null)
              onDone(state)
            })
          }
        >
          {pending ? 'Suppression…' : 'Supprimer'}
        </Button>
      </div>
    </div>
  )
}
