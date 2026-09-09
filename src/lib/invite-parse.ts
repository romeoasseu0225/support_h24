/**
 * Lecture d'une liste d'adresses collée par un administrateur, et déduction
 * d'un nom d'affichage à partir de chacune.
 *
 * Module pur, sans dépendance : la règle doit pouvoir être vérifiée par un
 * script, comme `cookie-policy.ts` et `invitation-message.ts`. C'est d'autant
 * plus vrai ici que les cas tordus viennent d'un copier-coller humain —
 * séparateurs mélangés, doublons, majuscules, formes « Nom <adresse> ».
 */

/** Sépare sur virgule, point-virgule, espace et retour à la ligne, mêlés. */
const SEPARATEURS = /[\s,;]+/

/**
 * Forme « Jean Dupont <jean@bpay.com> », que produisent les carnets d'adresses
 * et les copier-coller depuis un client de messagerie. Le nom fourni fait alors
 * foi : il vaut mieux que tout ce qu'on saurait déduire.
 */
const AVEC_NOM = /^(.*?)\s*<([^>]+)>$/

/** Validation volontairement modeste : le serveur SMTP tranchera vraiment. */
const ADRESSE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export type Invite = { email: string; name: string }

export type LectureInvites = {
  valides: Invite[]
  /** Entrées rejetées, rendues telles quelles pour que l'auteur les retrouve. */
  invalides: string[]
  /** Adresses répétées dans la même saisie, signalées sans être une erreur. */
  doublons: string[]
}

/**
 * Déduit un nom d'affichage de la partie locale d'une adresse.
 *
 * « jean.dupont@bpay.com » donne « Jean Dupont ». C'est une SUPPOSITION, et
 * elle se trompera : « jdupont », « contact », « j.d.2 » ne sont pas des noms.
 * Elle vaut quand même mieux que l'adresse brute affichée partout dans
 * l'interface, et la personne peut la corriger depuis « Mon compte ».
 *
 * Les chiffres finaux sont retirés — « jean.dupont2 » vient d'une homonymie de
 * boîte aux lettres, pas d'un patronyme.
 */
export function nomDepuisEmail(email: string): string {
  const local = email.split('@')[0] ?? ''
  const mots = local
    .replace(/\d+$/, '')
    .split(/[._-]+/)
    .filter(Boolean)
    .map((mot) => mot.charAt(0).toUpperCase() + mot.slice(1).toLowerCase())

  // Une partie locale sans séparateur ni lettre exploitable — « x », « 42 » —
  // ne donnerait qu'un nom vide, pire que l'adresse elle-même.
  return mots.join(' ') || email
}

export function lireInvites(saisie: string): LectureInvites {
  const valides: Invite[] = []
  const invalides: string[] = []
  const doublons: string[] = []
  const vues = new Set<string>()

  /*
    Découpage en deux temps, plutôt qu'une expression régulière unique.

    D'abord les segments : retour à la ligne, virgule et point-virgule. Ce sont
    les séparateurs d'ENTRÉES, ceux que produisent un tableur, un carnet
    d'adresses ou une liste tapée à la main.

    Ensuite seulement, l'espace. Il est ambigu : séparateur entre deux adresses
    nues, mais partie intégrante d'un nom dans « Awa Traoré <awa@bpay.com> ».
    Un segment est donc lu comme une forme nommée s'il en a la structure, et
    comme une suite d'adresses sinon.

    Limite assumée : mêler les deux dans un même segment, sans virgule ni retour
    à la ligne, perd l'adresse nue. Aucun copier-coller réel ne produit cela, et
    la traiter demanderait de deviner où finit une adresse et où commence un nom.
  */
  for (const segment of saisie.split(/[\n,;]+/)) {
    const entree = segment.trim()
    if (!entree) continue

    if (AVEC_NOM.test(entree)) {
      traiter(entree)
      continue
    }
    for (const brut of entree.split(SEPARATEURS)) {
      if (brut.trim()) traiter(brut.trim())
    }
  }

  function traiter(entree: string): void {
    const avecNom = AVEC_NOM.exec(entree)
    const email = (avecNom ? avecNom[2]! : entree).trim().toLowerCase()
    const nomFourni = avecNom?.[1]?.trim().replace(/^["']|["']$/g, '') ?? ''

    if (!ADRESSE.test(email)) {
      invalides.push(entree)
      return
    }
    if (vues.has(email)) {
      doublons.push(email)
      return
    }
    vues.add(email)
    valides.push({ email, name: nomFourni || nomDepuisEmail(email) })
  }

  return { valides, invalides, doublons }
}
