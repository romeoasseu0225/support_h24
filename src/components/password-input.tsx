'use client'

/**
 * Champ de mot de passe avec bascule d'affichage.
 *
 * Saisir un mot de passe à l'aveugle sur un clavier de téléphone, où la lettre
 * frappée ne s'affiche qu'un instant, produit des échecs de connexion qu'on
 * attribue au mot de passe plutôt qu'à la frappe. L'œil règle ce doute.
 *
 * Le champ reste un `input` ordinaire : c'est son `type` qui change. Les
 * gestionnaires de mots de passe et le remplissage automatique continuent donc
 * de le reconnaître, ce qu'une réimplémentation maison aurait cassé.
 */

import { useId, useState, type ComponentProps } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from './ui'

export function PasswordInput({
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'>) {
  const [visible, setVisible] = useState(false)
  const description = useId()

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        aria-describedby={description}
        /*
          `pr-10` réserve la place du bouton : sans cette marge, un mot de passe
          long passerait sous l'icône.

          `[&::-ms-reveal]:hidden` retire l'œil natif d'Edge, qui viendrait
          doubler le nôtre — deux yeux côte à côte, dont un seul répond au
          clavier.
        */
        className={`pr-10 [&::-ms-reveal]:hidden ${className ?? ''}`}
      />

      {/*
        Le bouton occupe toute la hauteur du champ et vient s'aligner sur son
        bord droit, l'icône restant en retrait de 12 px. Deux effets voulus.

        Il se lit comme une partie du champ, et non comme une pastille posée
        dessus : c'est ce que donnait la version précédente, calée à 4 px du
        bord avec un fond au survol qui mordait sur la bordure.

        La cible tactile fait alors toute la hauteur de la saisie, ce qui
        compte sur un téléphone — c'est justement là que la bascule sert.

        Le survol ne change que la couleur : un fond rectangulaire déborderait
        du coin arrondi du champ.
      */}
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        aria-pressed={visible}
        className="absolute inset-y-px right-px flex items-center rounded-r-lg px-3 text-faint transition-colors hover:text-ink focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary/20"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>

      {/*
        L'état de la bascule est annoncé aux lecteurs d'écran : `aria-pressed`
        seul dit « enfoncé », il ne dit pas que le mot de passe est désormais
        lisible à l'écran — ce qui compte quand on n'est pas seul devant.
      */}
      <span id={description} className="sr-only" aria-live="polite">
        {visible ? 'Le mot de passe est visible à l’écran.' : ''}
      </span>
    </div>
  )
}
