'use client'

/**
 * Coque de l'application : barre latérale fixe sur grand écran, tiroir sur
 * mobile.
 *
 * La barre mesurait 240 px et ne se repliait jamais. Sur un téléphone de
 * 360 px de large, elle mangeait les deux tiers de l'écran et rendait toute
 * consultation impossible — l'application était de fait réservée au bureau.
 *
 * Le repli tient en trois exigences, chacune apprise d'un défaut courant :
 *
 * Le tiroir se referme au changement de page. Sans cela, on tape un lien, la
 * page change derrière un panneau resté ouvert, et il faut un second geste
 * pour voir le résultat de son propre clic.
 *
 * Le contenu sous le tiroir ne défile pas quand il est ouvert. Le défilement
 * « qui traverse » est le défaut le plus répandu des tiroirs mobiles : on croit
 * faire défiler le menu, c'est la page derrière qui bouge.
 *
 * La barre reste un seul composant. Deux rendus — un pour mobile, un pour le
 * bureau — divergeraient à la première entrée de menu ajoutée d'un seul côté.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'

export function AppShell({
  sidebar,
  children,
}: {
  sidebar: ReactNode
  children: ReactNode
}) {
  const chemin = usePathname()
  const [ouvert, setOuvert] = useState(false)

  /**
   * Refermer au changement de page — ajusté PENDANT le rendu, non dans un effet.
   *
   * C'est le motif que React recommande pour remettre un état à zéro quand une
   * valeur d'entrée change, et il vaut mieux ici qu'un effet : le tiroir n'est
   * jamais peint ouvert sur la page suivante, alors qu'un effet laisserait
   * passer une image avec l'ancien état avant de le corriger.
   */
  const [cheminPrecedent, setCheminPrecedent] = useState(chemin)
  if (chemin !== cheminPrecedent) {
    setCheminPrecedent(chemin)
    setOuvert(false)
  }

  // Bloquer le défilement de la page tant que le tiroir est ouvert.
  useEffect(() => {
    if (!ouvert) return
    const precedent = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = precedent
    }
  }, [ouvert])

  // Échap referme, comme toute surface temporaire.
  useEffect(() => {
    if (!ouvert) return
    const auClavier = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOuvert(false)
    }
    window.addEventListener('keydown', auClavier)
    return () => window.removeEventListener('keydown', auClavier)
  }, [ouvert])

  return (
    <div className="flex min-h-screen">
      {/*
        Une seule instance de la barre, dont seul le POSITIONNEMENT change :
        colonne du flux à partir de `lg`, panneau flottant en deçà. C'est ce qui
        garantit que les deux affichages ne divergeront jamais.
      */}
      <aside
        /*
          `invisible` fermé, `lg:visible` toujours : sorti de l'écran par la
          seule translation, le tiroir gardait ses liens dans l'ordre de
          tabulation. Un utilisateur au clavier traversait donc un menu qu'il ne
          voyait pas. `visibility: hidden` les en retire, et la variante `lg`
          rend la barre au bureau, où elle n'est jamais repliée.
        */
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col border-r border-border bg-surface transition-transform duration-200 lg:visible lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-60 lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:transition-none print:hidden ${
          ouvert ? 'visible translate-x-0 shadow-xl' : 'invisible -translate-x-full'
        }`}
      >
        <button
          type="button"
          onClick={() => setOuvert(false)}
          aria-label="Fermer le menu"
          className="absolute right-2 top-2 rounded-md p-2 text-faint transition-colors hover:bg-subtle hover:text-ink lg:hidden"
        >
          <X className="size-5" />
        </button>
        {sidebar}
      </aside>

      {/* Voile : ferme au clic, et rend visible que la page est en retrait. */}
      {ouvert ? (
        <button
          type="button"
          aria-label="Fermer le menu"
          onClick={() => setOuvert(false)}
          className="fixed inset-0 z-30 cursor-default bg-ink/40 lg:hidden"
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {/*
          Barre supérieure mobile. Elle porte le bouton d'ouverture et rappelle
          le nom de l'application : sans elle, le tiroir refermé, plus rien à
          l'écran ne dirait où l'on se trouve.
        */}
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-surface px-4 py-3 lg:hidden print:hidden">
          <button
            type="button"
            onClick={() => setOuvert(true)}
            aria-label="Ouvrir le menu"
            aria-expanded={ouvert}
            className="-ml-1 rounded-lg p-2 text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            <Menu className="size-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-[10px] font-bold tracking-tight text-white">
              H24
            </div>
            <span className="text-sm font-semibold text-ink">SupportH24</span>
          </div>
        </header>

        {/*
          Marges resserrées sur petit écran : 32 px de chaque côté sur un
          téléphone de 360 px, c'est 18 % de la largeur perdus avant le premier
          caractère.
        */}
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7 print:p-0">
          {children}
        </main>
      </div>
    </div>
  )
}
