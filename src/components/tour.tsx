'use client'

/**
 * Moteur des visites guidées.
 *
 * Écrit à la main plutôt qu’emprunté à driver.js ou Shepherd. Le projet ne
 * porte aucune dépendance d’interface hors `lucide-react`, et ce fichier tient
 * en deux cents lignes qu’on peut lire : le rapport est en faveur du code.
 *
 * Trois exigences ont façonné ce qui suit.
 *
 * Une ancre absente ne doit JAMAIS bloquer. Un rôle « lecture seule » ne voit
 * pas le bouton de synchronisation ; la pagination n’existe qu’au-delà d’une
 * page. L’étape se saute, la visite continue. Le contraire — une visite qui
 * s’arrête sur un écran vide — est pire que pas de visite du tout.
 *
 * Le trou dans le voile suit sa cible. Une position figée au premier rendu
 * dérive dès que la page défile ou que la fenêtre change de taille, et la
 * bulle finit par désigner du vide.
 *
 * Rien n’est jamais imposé deux fois. Une visite terminée est retenue dans le
 * navigateur : elle ne se relance qu’à la demande.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { usePathname } from 'next/navigation'
import { CircleHelp, X } from 'lucide-react'
import { visiteParId, visitePour, type Etape, type Visite } from '@/lib/guide/tours'

const CLE_STOCKAGE = 'visites-terminees'

/** Marge autour de l’élément mis en avant, en pixels. */
const RESPIRATION = 8

// ------------------------------------------------------------------ Mémoire

function lireTerminees(): string[] {
  try {
    const brut = localStorage.getItem(CLE_STOCKAGE)
    const valeur: unknown = brut ? JSON.parse(brut) : []
    return Array.isArray(valeur) ? valeur.filter((v) => typeof v === 'string') : []
  } catch {
    // Navigation privée, stockage refusé, valeur corrompue : la visite reste
    // utilisable, elle oublie simplement qu’elle a déjà été faite.
    return []
  }
}

function marquerTerminee(id: string): void {
  try {
    const deja = lireTerminees()
    if (!deja.includes(id)) {
      localStorage.setItem(CLE_STOCKAGE, JSON.stringify([...deja, id]))
    }
  } catch {
    /* sans effet : voir lireTerminees */
  }
}

// ------------------------------------------------------------------ Contexte

type Commandes = { demarrer: (id: string) => void; visiteDeLaPage?: Visite }

const Contexte = createContext<Commandes>({ demarrer: () => {} })

export function useVisite(): Commandes {
  return useContext(Contexte)
}

// ------------------------------------------------------------------ Position

type Cadre = { haut: number; gauche: number; largeur: number; hauteur: number }

function cadreDe(element: Element): Cadre {
  const r = element.getBoundingClientRect()
  return {
    haut: r.top - RESPIRATION,
    gauche: r.left - RESPIRATION,
    largeur: r.width + RESPIRATION * 2,
    hauteur: r.height + RESPIRATION * 2,
  }
}

/**
 * L'élément visé, à condition qu'il soit RÉELLEMENT visible.
 *
 * Présent dans le DOM ne suffit pas. Sur mobile, la barre latérale devient un
 * tiroir replié : ses entrées restent dans le document, en `visibility: hidden`,
 * et un simple `querySelector` les trouverait. L'étape se jouerait alors en
 * désignant une zone vide de l'écran — pire qu'une étape sautée, puisque le
 * lecteur chercherait ce qu'on lui montre.
 *
 * Le même filtre couvre tout élément masqué par une règle de style plutôt que
 * retiré du rendu, sans que les visites aient à connaître ces cas un par un.
 */
function ancre(nom: string): HTMLElement | null {
  const element = document.querySelector<HTMLElement>(
    `[data-tour="${CSS.escape(nom)}"]`,
  )
  if (!element) return null

  const style = getComputedStyle(element)
  if (style.visibility === 'hidden' || style.display === 'none') return null

  // Un élément replié ou vide n'a rien à montrer non plus.
  const r = element.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return null

  return element
}

// ------------------------------------------------------------------ Moteur

export function VisiteGuidee({ children }: { children: ReactNode }) {
  const chemin = usePathname()

  /**
   * La visite et ses étapes jouables ne font qu’un seul état.
   *
   * Le filtrage — écarter les étapes dont l’ancre est absente de la page — se
   * fait UNE FOIS, au démarrage, et non à chaque rendu. Une liste qui se
   * réduirait en cours de route décalerait l’index et ferait sauter des étapes
   * au lecteur. Les tenir ensemble rend cette invariance évidente : on ne peut
   * pas changer l’une sans l’autre.
   */
  const [etat, setEtat] = useState<{ visite: Visite; etapes: Etape[] } | null>(null)
  const [index, setIndex] = useState(0)
  const [cadre, setCadre] = useState<Cadre | null>(null)

  const visiteDeLaPage = useMemo(() => visitePour(chemin), [chemin])

  const demarrer = useCallback((id: string) => {
    const v = visiteParId(id)
    if (!v) return

    const jouables = v.etapes.filter((e) => {
      if (ancre(e.ancre)) return true
      // Une étape facultative a le droit de manquer : bouton réservé à un rôle,
      // pagination absente sous une page. Les autres signalent une ancre
      // retirée du JSX — visible en développement, jamais bloquante en service.
      if (!e.facultative && process.env.NODE_ENV !== 'production') {
        console.warn(`[visite] ancre absente : ${e.ancre}`)
      }
      return false
    })

    if (jouables.length === 0) return
    setEtat({ visite: v, etapes: jouables })
    setIndex(0)
  }, [])

  const arreter = useCallback(() => {
    setEtat((courant) => {
      if (courant) marquerTerminee(courant.visite.id)
      return null
    })
    setCadre(null)
  }, [])

  const visite = etat?.visite
  const etapes = etat?.etapes
  const etape = etapes?.[index]

  /**
   * Lancement par l’adresse : /clients?visite=clients.
   *
   * La lecture se fait dans un effet, sur `window.location`, et NON avec
   * `useSearchParams`. Ce composant enveloppe toute la zone applicative :
   * `useSearchParams` y ferait basculer en rendu navigateur tout l’arbre client
   * jusqu’à la plus proche frontière `Suspense`, et ferait échouer la
   * compilation d’une page prérendue. Le paramètre n’est lu qu’une fois, au
   * montage — un état réactif serait payé bien trop cher.
   *
   * Le paramètre est ensuite retiré de l’adresse, sans quoi un rechargement
   * relancerait la visite indéfiniment. `history.replaceState` est reconnu par
   * le routeur de Next, qui reste ainsi synchrone avec l’adresse affichée.
   */
  useEffect(() => {
    const demande = new URLSearchParams(window.location.search).get('visite')
    if (!demande) return
    window.history.replaceState(null, '', window.location.pathname)

    // Le démarrage attend la première peinture, et ce n'est pas une précaution
    // de confort : `demarrer` filtre les étapes en interrogeant le DOM, et les
    // ancres de la page n'existent pas encore au moment où cet effet s'exécute.
    // Démarrer tout de suite écarterait toutes les étapes et n'ouvrirait rien.
    const image = requestAnimationFrame(() => demarrer(demande))
    return () => cancelAnimationFrame(image)
  }, [chemin, demarrer])

  // Suivi de la cible : au changement d’étape, puis à chaque défilement ou
  // redimensionnement tant que la visite est ouverte.
  useLayoutEffect(() => {
    if (!etape) return
    const cible = ancre(etape.ancre)
    if (!cible) return

    cible.scrollIntoView({ block: 'center', behavior: 'smooth' })

    const mesurer = () => setCadre(cadreDe(cible))
    mesurer()

    window.addEventListener('scroll', mesurer, true)
    window.addEventListener('resize', mesurer)
    return () => {
      window.removeEventListener('scroll', mesurer, true)
      window.removeEventListener('resize', mesurer)
    }
  }, [etape])

  const suivant = useCallback(() => {
    setIndex((i) => {
      if (i + 1 >= (etapes?.length ?? 0)) {
        arreter()
        return 0
      }
      return i + 1
    })
  }, [etapes, arreter])

  const precedent = useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])

  useEffect(() => {
    if (!visite) return
    const auClavier = (e: KeyboardEvent) => {
      if (e.key === 'Escape') arreter()
      else if (e.key === 'ArrowRight' || e.key === 'Enter') suivant()
      else if (e.key === 'ArrowLeft') precedent()
    }
    window.addEventListener('keydown', auClavier)
    return () => window.removeEventListener('keydown', auClavier)
  }, [visite, arreter, suivant, precedent])

  const commandes = useMemo<Commandes>(
    () => ({ demarrer, visiteDeLaPage }),
    [demarrer, visiteDeLaPage],
  )

  return (
    <Contexte.Provider value={commandes}>
      {children}
      {visite && etape && cadre ? (
        <Calque
          visite={visite}
          etape={etape}
          cadre={cadre}
          index={index}
          total={etapes!.length}
          onSuivant={suivant}
          onPrecedent={precedent}
          onFermer={arreter}
        />
      ) : null}
    </Contexte.Provider>
  )
}

// ------------------------------------------------------------------ Affichage

function Calque({
  visite,
  etape,
  cadre,
  index,
  total,
  onSuivant,
  onPrecedent,
  onFermer,
}: {
  visite: Visite
  etape: Etape
  cadre: Cadre
  index: number
  total: number
  onSuivant: () => void
  onPrecedent: () => void
  onFermer: () => void
}) {
  const bulle = useRef<HTMLDivElement>(null)

  // La bulle passe au-dessus quand il n’y a plus la place en dessous. Le calcul
  // reste volontairement grossier : une bulle légèrement décentrée se lit très
  // bien, une bulle hors écran ne se lit pas du tout.
  const enBas = cadre.haut + cadre.hauteur + 200 < window.innerHeight
  const dessus = etape.placement === 'haut' || (etape.placement !== 'bas' && !enBas)

  useEffect(() => {
    bulle.current?.focus()
  }, [etape])

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={visite.titre}>
      {/*
        Un seul élément fait tout le voile : l’ombre portée démesurée assombrit
        l’extérieur du rectangle et laisse la cible en clair. Quatre rectangles
        de bordure donneraient le même rendu au prix de quatre fois plus de
        calcul de position.
      */}
      <div
        className="pointer-events-none absolute rounded-lg ring-2 ring-primary transition-all duration-200"
        style={{
          top: cadre.haut,
          left: cadre.gauche,
          width: cadre.largeur,
          height: cadre.hauteur,
          boxShadow: '0 0 0 9999px rgba(16, 24, 40, 0.55)',
        }}
      />

      {/* Le clic hors de la bulle ferme, comme dans toute boîte de dialogue. */}
      <button
        type="button"
        aria-label="Fermer la visite"
        className="absolute inset-0 cursor-default"
        onClick={onFermer}
      />

      <div
        ref={bulle}
        tabIndex={-1}
        className="absolute w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface p-4 shadow-lg outline-none"
        style={{
          left: Math.min(
            Math.max(8, cadre.gauche),
            Math.max(8, window.innerWidth - 360),
          ),
          ...(dessus
            ? { bottom: Math.max(8, window.innerHeight - cadre.haut + 12) }
            : { top: cadre.haut + cadre.hauteur + 12 }),
        }}
      >
        <div className="mb-1 flex items-start justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-wide text-primary">
            {visite.titre}
          </p>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer la visite"
            className="-m-1 rounded p-1 text-faint transition-colors hover:bg-subtle hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <h2 className="text-sm font-semibold text-ink">{etape.titre}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{etape.texte}</p>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-xs tabular-nums text-faint">
            {index + 1} / {total}
          </span>
          <div className="flex gap-2">
            {index > 0 ? (
              <button
                type="button"
                onClick={onPrecedent}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-subtle hover:text-ink"
              >
                Précédent
              </button>
            ) : null}
            <button
              type="button"
              onClick={onSuivant}
              className="rounded-lg bg-primary px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
            >
              {index + 1 >= total ? 'Terminer' : 'Suivant'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Lanceur

/**
 * Bouton d’aide de l’en-tête. Il ne s’affiche que sur les pages qui ont une
 * visite : proposer une aide qui n’existe pas serait pire que ne rien proposer.
 */
export function BoutonVisite() {
  const { demarrer, visiteDeLaPage } = useVisite()
  if (!visiteDeLaPage) return null

  return (
    <button
      type="button"
      onClick={() => demarrer(visiteDeLaPage.id)}
      title={`Visite guidée : ${visiteDeLaPage.titre}`}
      aria-label={`Lancer la visite guidée : ${visiteDeLaPage.titre}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-subtle hover:text-ink"
    >
      <CircleHelp className="size-4" />
      Visite guidée
    </button>
  )
}
