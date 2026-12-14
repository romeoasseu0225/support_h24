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
        // Sur mobile, la barre devient un tiroir replié : l'étape se saute
        // plutôt que de désigner un menu que le lecteur ne voit pas.
        facultative: true,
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

  // ------------------------------------------------------------------
  {
    id: 'relances',
    route: '/relances',
    titre: 'Traiter ses relances',
    resume:
      'Comprendre ce qui ouvre une relance, et ce qui la referme — car ce n’est pas un clic.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'relances.miennes',
        titre: 'Ce qui vous revient',
        texte:
          'Les relances assignées à votre nom, les plus pressantes d’abord. Une relance s’ouvre toute seule quand la cadence prévue pour l’étape du client est dépassée : personne n’a à y penser.',
      },
      {
        ancre: 'relances.equipe',
        titre: 'Le reste du portefeuille',
        texte:
          'Les relances des autres, et celles que personne ne porte encore — repérables à leur mention « Non assigné » en rouge. Cette carte est visible de tous, volontairement : une relance oubliée ne doit dépendre de personne pour être vue.',
      },
      {
        ancre: 'relances.main',
        titre: 'La main sur un dossier',
        texte:
          'Cliquez la main pour annoncer que vous vous en occupez. Le dossier se grise alors pour les autres, à votre nom : deux personnes qui le traitent en même temps se contredisent devant le client, l’une promettant un délai que l’autre vient de démentir. Recliquez pour la rendre.',
        facultative: true,
      },
      {
        ancre: 'relances.balayage',
        titre: 'Le balayage manuel',
        texte:
          'Le balayage tourne déjà tout seul. Ce bouton sert à le déclencher tout de suite — après avoir modifié une cadence, par exemple, quand on ne veut pas attendre le prochain passage.',
        facultative: true,
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'alertes',
    route: '/alertes',
    titre: 'Suivre la détection proactive',
    resume:
      'Repérer une anomalie de transaction avant que le client n’appelle, et savoir quoi en faire.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'alertes.direct',
        titre: 'Le fil en direct',
        texte:
          'Cette bande dit si le surveillant tourne et quand il a sondé la base métier pour la dernière fois. Les alertes arrivent ici sans rechargement : laissez la page ouverte, elles se posent d’elles-mêmes.',
      },
      {
        ancre: 'alertes.pays',
        titre: 'Les transactions par pays',
        texte:
          'Le pays est celui du marchand, la transaction n’en portant pas. Ce tableau donne aux alertes le contexte qui leur manque : une alerte dit qu’un marchand décroche, cette ligne dit si tout un pays décroche avec lui — un incident d’opérateur national s’y lit d’un coup d’œil.',
        facultative: true,
      },
      {
        ancre: 'alertes.liste',
        titre: 'Les alertes du jour',
        texte:
          'Chaque alerte porte les faits qui l’ont déclenchée — volumes, échecs, montants — et non une interprétation. Quand l’IA est active, un message de prise de contact est proposé : il se relit et se corrige avant tout envoi.',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'blocages',
    route: '/blocages',
    titre: 'Lire les blocages',
    resume:
      'Distinguer le blocage isolé du problème récurrent, qui se traite en amont plutôt que client par client.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'blocages.frictions',
        titre: 'Les frictions récurrentes',
        texte:
          'Le regroupement par catégorie est ce qui rend cette page utile : trois clients bloqués sur la même étape de documentation ne sont pas trois incidents, mais un défaut de documentation.',
      },
      {
        ancre: 'blocages.liste',
        titre: 'Tous les blocages ouverts',
        texte:
          'La liste complète du portefeuille, tous clients confondus. Un blocage se résout depuis la fiche du client concerné, en consignant ce qui l’a levé — c’est ce qui alimente les catégories ci-dessus.',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'equipe',
    route: '/equipe',
    titre: 'Gérer l’équipe',
    resume: 'Comptes, rôles et groupes de travail.',
    audience: 'admin',
    etapes: [
      {
        ancre: 'equipe.onglets',
        titre: 'Membres et groupes',
        texte:
          'Deux vues séparées. Les membres portent les rôles, qui décident de ce que chacun peut faire ; les groupes servent à répartir les portefeuilles, sans changer aucun droit.',
      },
      {
        ancre: 'equipe.panneau',
        titre: 'Le contenu de l’onglet',
        texte:
          'Désactiver un compte vaut mieux que le supprimer : l’historique des contacts et des relances reste rattaché à son auteur, et la trace de qui a fait quoi survit au départ de la personne.',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'rentabilite',
    route: '/rentabilite',
    titre: 'Lire la balance financière',
    resume: 'Ce que chaque marchand rapporte, ce qu’il coûte, et ce qu’il reste.',
    audience: 'admin',
    etapes: [
      {
        ancre: 'rentabilite.balance',
        titre: 'La balance',
        texte:
          'Les chiffres viennent d’agrégats quotidiens recopiés depuis la base métier, et non d’un calcul à la volée : c’est ce qui rend les vues par mois et par année possibles. Une journée passée ne change plus, seuls les jours récents sont rafraîchis.',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'reglages',
    route: '/reglages',
    titre: 'Configurer l’espace',
    resume: 'Canaux d’alerte et fonctions IA, avec ce que chacun suppose.',
    audience: 'admin',
    etapes: [
      {
        ancre: 'reglages.ia',
        titre: 'Les fonctions IA',
        texte:
          'L’interrupteur ne vaut que si une clé est configurée sur le serveur. Coupées, les fonctions IA disparaissent proprement : l’import des conversations et le suivi continuent, seule l’analyse s’arrête.',
      },
      {
        ancre: 'reglages.bpay',
        titre: 'La base métier',
        texte:
          'La connexion à la base de paiement, que seul un super administrateur renseigne. Elle est testée avant d’être enregistrée et toujours ouverte en lecture seule. Sans elle, la détection proactive, la rentabilité et la synchronisation des marchands restent éteintes.',
      },
      {
        ancre: 'reglages.email',
        titre: 'Le canal e-mail',
        texte:
          'Renseignez le serveur d’envoi, puis choisissez quelles alertes le déclenchent. Le mot de passe est chiffré avant d’être stocké ; il ne se relit jamais, il se remplace.',
      },
      {
        ancre: 'reglages.invitations',
        titre: 'Inviter des collègues',
        texte:
          'Collez les adresses, choisissez un rôle : un compte est créé pour chacun et ses accès lui sont envoyés. Le panneau est ici, et non sur l’écran Équipe, parce qu’il dépend du serveur d’envoi configuré juste au-dessus — sans lui, les comptes existeraient sans que personne en reçoive les clés.',
        facultative: true,
      },
      {
        ancre: 'reglages.slack',
        titre: 'Le canal Slack',
        texte:
          'Même principe, sur un canal d’équipe. Utile pour ce qui demande une réaction immédiate, là où l’e-mail convient mieux aux récapitulatifs.',
        placement: 'haut',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'profil',
    route: '/profil',
    titre: 'Tenir son compte',
    resume: 'Mot de passe, notifications et sessions ouvertes.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'profil.motdepasse',
        titre: 'Changer son mot de passe',
        texte:
          'Le changement ferme toutes vos autres sessions, sur les autres appareils comme sur les autres navigateurs. C’est voulu : c’est ce qui rend le changement utile après un doute.',
      },
      {
        ancre: 'profil.notifications',
        titre: 'Les notifications du navigateur',
        texte:
          'L’abonnement vaut pour ce navigateur-là, et pour lui seul : l’activer sur votre poste ne l’active pas sur votre téléphone. Le refus du navigateur se règle dans ses propres paramètres, pas ici.',
      },
      {
        ancre: 'profil.sessions',
        titre: 'Vos sessions ouvertes',
        texte:
          'Une ligne par navigateur connecté. Une session que vous ne reconnaissez pas justifie un changement de mot de passe immédiat, qui la fermera.',
        placement: 'haut',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'client-nouveau',
    route: '/clients/nouveau',
    titre: 'Créer un dossier',
    resume: 'Quand créer une fiche à la main, et ce qui se remplit tout seul ensuite.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'client-nouveau.formulaire',
        titre: 'Le formulaire',
        texte:
          'À réserver aux prospects sans compte marchand — découverte de la documentation, tests d’API. Les autres arrivent par la mise à jour depuis la base métier, qui les tient à jour ensuite. Le responsable décide de qui recevra les relances.',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'client',
    route: '/clients/[id]',
    titre: 'Tenir une fiche client',
    resume:
      'Consigner un échange, suivre l’avancement, et lever un blocage — tout se fait ici.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'client.entete',
        titre: 'L’état du dossier',
        texte:
          'Étape dans le tunnel, niveau de risque et dernier contact. C’est le résumé qu’on relit avant d’appeler, pour ne pas faire répéter le client.',
      },
      {
        ancre: 'client.main',
        titre: 'Prendre la main',
        texte:
          'Annoncez que vous intervenez : le dossier se grise pour les autres, à votre nom, et reste consultable — on doit pouvoir lire un dossier qu’on ne peut pas modifier, ne serait-ce que pour savoir quoi dire à celui qui l’occupe. Rendez-la en repartant. Un administrateur peut reprendre une main oubliée, sans quoi un départ en congé rendrait le dossier intouchable.',
        placement: 'bas',
      },
      {
        ancre: 'client.contact',
        titre: 'Consigner un échange',
        texte:
          'C’est ce geste, et lui seul, qui referme une relance. Enregistrer un contact remet le compteur de silence à zéro et recalcule le risque — d’où l’importance de le faire au moment où l’échange a lieu.',
      },
      {
        ancre: 'client.import',
        titre: 'L’import WhatsApp',
        texte:
          'Déposez l’export de la conversation du groupe. Les messages sont découpés, datés, et analysés si l’IA est active — de quoi rattraper des mois d’historique qui ne seraient jamais saisis à la main.',
        facultative: true,
      },
      {
        ancre: 'client.jalons',
        titre: 'Les jalons',
        texte:
          'Les étapes techniques de l’intégration. Cocher un jalon fait avancer le client dans le tunnel : c’est la source du tableau de bord, pas un décor.',
      },
      {
        ancre: 'client.blocages',
        titre: 'Les blocages',
        texte:
          'Ouvrez un blocage dès qu’une intégration s’arrête, avec sa catégorie. C’est ce classement qui alimente les frictions récurrentes de la page Blocages, et qui fait remonter les problèmes de fond.',
      },
      {
        ancre: 'client.rapport',
        titre: 'Le rapport',
        texte:
          'Une synthèse imprimable des points critiques sur la période choisie. Pensée pour un comité ou un point client, sans avoir à recopier quoi que ce soit.',
        placement: 'bas',
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'client-rapport',
    route: '/clients/[id]/rapport',
    titre: 'Éditer un rapport client',
    resume: 'Choisir la période et l’origine des données, puis imprimer.',
    audience: 'tous',
    etapes: [
      {
        ancre: 'rapport.filtres',
        titre: 'Période et origine',
        texte:
          'La période cadre ce qui est compté ; l’origine dit d’où viennent les blocages retenus — saisie manuelle, import WhatsApp, ou les deux. Les deux réglages voyagent dans l’adresse, donc un lien copié rouvre le même rapport.',
      },
      {
        ancre: 'rapport.impression',
        titre: 'Imprimer',
        texte:
          'La mise en page bascule à l’impression : menu et boutons disparaissent, le rapport occupe la page entière. « Enregistrer en PDF » depuis la boîte d’impression donne le document à diffuser.',
      },
    ],
  },
]

/**
 * Vrai si l’adresse correspond au gabarit, `[id]` valant n’importe quel segment.
 *
 * Le nombre de segments doit concorder : sans cette contrainte, `/clients/[id]`
 * avalerait `/clients/abc/rapport`, qui a sa propre visite.
 */
function correspond(gabarit: string, adresse: string): boolean {
  const g = gabarit.split('/')
  const a = adresse.split('/')
  if (g.length !== a.length) return false
  return g.every((seg, i) => (seg.startsWith('[') && seg.endsWith(']') ? a[i] !== '' : seg === a[i]))
}

/**
 * La visite associée à une page, s’il y en a une.
 *
 * L’égalité stricte est essayée d’abord : `/clients/nouveau` a sa propre visite
 * et ne doit pas être capturée par le gabarit `/clients/[id]`, qui l’accepterait
 * pourtant. Une route littérale l’emporte donc toujours sur un gabarit.
 */
export function visitePour(route: string): Visite | undefined {
  return (
    VISITES.find((v) => v.route === route) ??
    VISITES.find((v) => v.route.includes('[') && correspond(v.route, route))
  )
}

export function visiteParId(id: string): Visite | undefined {
  return VISITES.find((v) => v.id === id)
}
