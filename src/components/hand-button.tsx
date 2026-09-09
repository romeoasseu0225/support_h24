'use client'

/**
 * Bouton de prise de main, partagé par la fiche client et la liste des relances.
 *
 * Un seul composant pour les deux écrans : la main est le même geste, et deux
 * implémentations divergeraient dès la première correction — celle de la liste
 * survivrait à celle de la fiche, ou l'inverse.
 *
 * Trois états, trois apparences. Le libellé nomme toujours l'occupant plutôt
 * que d'afficher « verrouillé » : savoir que le dossier est pris n'aide pas,
 * savoir à qui parler oui.
 */

import { useState, useTransition } from 'react'
import { Hand, Lock } from 'lucide-react'
import { claimClient, releaseClient } from '@/app/(app)/clients/actions'

export type EtatMainVue = {
  /** Nom de l'occupant, ou `null` si le dossier est libre. */
  occupantNom: string | null
  /** Vrai si c'est l'utilisateur courant qui tient la main. */
  parMoi: boolean
  /** Vrai si l'utilisateur peut prendre la main. */
  peutPrendre: boolean
  /** Vrai si l'utilisateur peut la rendre — la sienne, ou celle d'un autre. */
  peutRendre: boolean
}

export function HandButton({
  clientId,
  etat,
  compact = false,
}: {
  clientId: string
  etat: EtatMainVue
  /** Version réduite, pour une ligne de tableau : icône seule. */
  compact?: boolean
}) {
  const [erreur, setErreur] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const agir = () =>
    start(async () => {
      const r = etat.parMoi || etat.peutRendre ? await releaseClient(clientId) : await claimClient(clientId)
      setErreur(r.error ?? null)
    })

  // Occupé par un autre, sans droit de reprise : rien à cliquer, seulement à
  // lire. Un bouton désactivé sans explication laisserait chercher pourquoi.
  if (etat.occupantNom && !etat.parMoi && !etat.peutRendre) {
    return (
      <span
        title={`${etat.occupantNom} intervient sur ce dossier`}
        className="inline-flex items-center gap-1.5 rounded-md bg-warn-soft px-2 py-1 text-xs font-medium text-warn"
      >
        <Lock className="size-3.5 shrink-0" />
        {compact ? null : etat.occupantNom}
      </span>
    )
  }

  const rendre = etat.parMoi || (etat.occupantNom !== null && etat.peutRendre)

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <button
        type="button"
        onClick={agir}
        disabled={pending}
        title={
          rendre
            ? etat.parMoi
              ? 'Rendre la main : le dossier redevient libre'
              : `Reprendre la main à ${etat.occupantNom}`
            : 'Prendre la main : vous seul interviendrez sur ce dossier'
        }
        aria-pressed={etat.parMoi}
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
          etat.parMoi
            ? 'bg-primary-soft text-primary hover:bg-primary/15'
            : etat.occupantNom
              ? 'bg-warn-soft text-warn hover:bg-warn/15'
              : 'text-muted hover:bg-subtle hover:text-ink'
        }`}
      >
        <Hand className="size-3.5 shrink-0" />
        {compact ? null : rendre ? (etat.parMoi ? 'Rendre la main' : `Reprendre à ${etat.occupantNom}`) : 'Prendre la main'}
      </button>
      {erreur ? <span className="text-xs text-danger">{erreur}</span> : null}
    </span>
  )
}
