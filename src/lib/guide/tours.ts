/**
 * Visites guidées : le guide qui s’exécute sur les vraies pages.
 *
 * `content.ts` est une formation à lire, assis. Celui-ci désigne les vrais
 * boutons, dans l’interface réelle, pendant qu’on s’en sert. Les deux se
 * complètent et ne se recopient pas : une visite dit « ce bouton-là, et ce
 * qu’il déclenche », le guide dit « pourquoi cette fonction existe ».
 *
 * Écrit comme une structure de données, sans JSX ni dépendance, pour les mêmes
 * raisons que `content.ts` : le texte reste relisable et corrigeable par
 * quelqu’un qui n’écrit pas de React, et il peut alimenter d’autres supports.
 */

import type { Audience } from './content'

export type Placement = 'auto' | 'haut' | 'bas'

export type Etape = {
  /**
   * Valeur de l’attribut `data-tour` porté par l’élément visé.
   *
   * Un attribut dédié, et non un sélecteur CSS : une classe change au premier
   * restylage et casserait la visite en silence. `data-tour` se voit en lisant
   * le JSX, et `npm run check:tours` échoue si l’ancre disparaît.
   */
  ancre: string
  titre: string
  texte: string
  /**
   * Étape sautée sans bruit quand l’ancre est absente de la page.
   *
   * Deux cas légitimes : un élément réservé à un rôle — le bouton de
   * synchronisation n’existe pas pour un lecteur — et un élément conditionnel,
   * comme la pagination, qui ne s’affiche qu’au-delà d’une page. Sans ce
   * drapeau, `check:tours` signalerait une ancre manquante à tort.
   */
  facultative?: boolean
  placement?: Placement
}

export type Visite = {
  id: string
  /** Page sur laquelle la visite se déroule. */
  route: string
  titre: string
  /** Une phrase : ce que le lecteur saura faire à la fin. */
  resume: string
  audience: Audience
  etapes: Etape[]
}

export const VISITES: Visite[] = [
  // ------------------------------------------------------------------
  {
    id: 'tableau-de-bord',
    route: '/',
    titre: 'Lire son tableau de bord',
    resume:
      'Repérer en un coup d’œil ce qui demande une action aujourd’hui, et dans quel ordre.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'nav.principale',
        titre: 'Le menu',
        texte:
          'Tout l’outil tient dans cette colonne. Les pastilles chiffrées à droite des entrées comptent ce qui vous attend : elles se mettent à jour à chaque chargement, sans que vous ayez à rafraîchir.',
        placement: 'bas',
      },
      {
        ancre: 'tdb.chiffres',
        titre: 'Les quatre chiffres',
        texte:
          'L’état du portefeuille en une ligne. Les couleurs ne sont pas décoratives : une relance en attente ou un blocage ouvert passe en rouge ou en orange, et vaut vérification avant la fin de la journée.',
      },
      {
        ancre: 'tdb.relances',
        titre: 'Vos relances du jour',
        texte:
          'Les clients qui attendent un contact, les plus urgents en tête. Si vous êtes administrateur, la liste couvre toute l’équipe ; sinon, seulement les dossiers qui vous sont assignés.',
      },
      {
        ancre: 'tdb.risque',
        titre: 'Le portefeuille à risque',
        texte:
          'Le score combine trois signaux : le silence depuis le dernier échange, la satisfaction déclarée et les blocages ouverts. Un client peut y figurer sans qu’aucune relance ne soit due — c’est justement là qu’il est utile.',
      },
      {
        ancre: 'tdb.tunnel',
        titre: 'Le tunnel d’intégration',
        texte:
          'La répartition des dossiers par étape. Une barre qui gonfle au milieu du tunnel signale un point de friction récurrent, à traiter en amont plutôt que client par client.',
        placement: 'haut',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'clients',
    route: '/clients',
    titre: 'Tenir son portefeuille',
    resume:
      'Retrouver un dossier, comprendre d’où viennent les fiches, et savoir quand en créer une à la main.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'clients.filtres',
        titre: 'Retrouver un dossier',
        texte:
          'La recherche porte sur le nom, et le filtre sur l’étape du tunnel. Les deux se cumulent, et survivent au changement de page : passer à la page suivante ne vous renvoie pas sur le portefeuille entier.',
      },
      {
        ancre: 'clients.sync',
        titre: 'La mise à jour depuis la base métier',
        texte:
          'Ce bouton importe les marchands déjà enregistrés côté BPay. Il ne crée jamais de doublon et n’efface rien : un dossier existant est complété, pas remplacé.',
        facultative: true,
      },
      {
        ancre: 'clients.nouveau',
        titre: 'Créer un dossier à la main',
        texte:
          'Pour un prospect qui n’a pas encore de compte marchand — en découverte de la documentation ou en tests d’API. Les autres arrivent tout seuls par la mise à jour.',
        facultative: true,
      },
      {
        ancre: 'clients.tableau',
        titre: 'Lire la liste',
        texte:
          'La colonne « Dernier contact » est celle qui trahit le plus vite un dossier oublié. La colonne « Risque », tout à droite, reprend le score du tableau de bord : cliquez un en-tête de ligne pour ouvrir la fiche complète.',
      },
      {
        ancre: 'clients.pagination',
        titre: 'Naviguer dans les pages',
        texte:
          'Le portefeuille se lit par pages. Vos filtres sont conservés d’une page à l’autre — l’adresse porte la recherche, l’étape et le numéro de page, donc un lien copié rouvre exactement la même vue.',
        facultative: true,
        placement: 'haut',
      },
    ],
  },
]

/** La visite associée à une page, s’il y en a une. */
export function visitePour(route: string): Visite | undefined {
  return VISITES.find((v) => v.route === route)
}

export function visiteParId(id: string): Visite | undefined {
  return VISITES.find((v) => v.id === id)
}
