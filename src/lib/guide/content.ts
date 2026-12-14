/**
 * Contenu de la formation SupportH24.
 *
 * Écrit comme une structure de données, et non comme du JSX, pour une raison
 * précise : le même contenu alimente l'écran interactif et le PDF de
 * formation. Deux rédactions séparées auraient divergé dès la première
 * correction — celle du PDF, distribué, aurait survécu à celle de l'écran.
 *
 * Aucune dépendance : ce module est lu aussi bien par le navigateur que par
 * le script de génération du PDF, qui tourne hors de Next.
 */

export type NoteTone = 'info' | 'warn' | 'danger' | 'success'

export type Block =
  | { k: 'p'; text: string }
  | { k: 'ul'; items: string[] }
  | { k: 'ol'; items: string[] }
  | { k: 'steps'; items: { t: string; d: string }[] }
  | { k: 'note'; tone: NoteTone; title: string; text: string }
  | { k: 'table'; head: string[]; rows: string[][]; caption?: string }
  | { k: 'code'; lines: string[]; caption?: string }
  | { k: 'toggle'; summary: string; blocks: Block[] }
  | { k: 'check'; id: string; title: string; items: string[] }

/**
 * À qui la section s'adresse.
 *
 * `tous`, `support` et `admin` sont des repères de lecture : ils disent qui est
 * concerné, sans rien masquer — un lecteur en lecture seule gagne à comprendre
 * comment se consigne un contact, même s'il ne le fera pas.
 *
 * `super` est différent : il **restreint réellement**. La section disparaît
 * pour qui n'est pas super administrateur, et sort du PDF distribuable. Sans
 * cela, la mention « réservé » ne serait qu'un décor.
 */
export type Audience = 'tous' | 'support' | 'admin' | 'super'

/** Vrai si la section est réservée, et non simplement étiquetée. */
export function isRestricted(section: Section): boolean {
  return section.audience === 'super'
}

export const AUDIENCE_LABELS: Record<Audience, string> = {
  tous: 'Tout le monde',
  support: 'Support et au-dessus',
  admin: 'Administrateurs',
  super: 'Super administrateur',
}

export type Section = {
  id: string
  title: string
  lead: string
  audience: Audience
  /** Durée de lecture indicative, en minutes. */
  minutes: number
  blocks: Block[]
}

export type Part = {
  id: string
  title: string
  /** Ce que le lecteur saura faire à la fin de la partie. */
  goal: string
  sections: Section[]
}

export const GUIDE_TITLE = 'SupportH24 — Guide de formation'
export const GUIDE_SUBTITLE =
  'Suivi des intégrations clients et partenaires BPay'
export const GUIDE_VERSION = '1re édition'

// =====================================================================

export const GUIDE: Part[] = [
  // ------------------------------------------------------------------
  {
    id: 'comprendre',
    title: 'Comprendre l’outil',
    goal: 'Savoir à quoi sert SupportH24, avec quels mots, et ce que votre rôle vous ouvre.',
    sections: [
      {
        id: 'pourquoi',
        title: 'Le problème que SupportH24 résout',
        lead: 'Un client ne se perd presque jamais d’un coup. Il se perd en silence.',
        audience: 'tous',
        minutes: 4,
        blocks: [
          {
            k: 'p',
            text: 'Une intégration BPay dure des semaines et passe par beaucoup de mains : un échange WhatsApp ici, un appel là, une clé d’API envoyée par courriel. Rien de tout cela ne laisse de trace exploitable. Le jour où un client cesse de répondre, personne ne s’en aperçoit — parce que **personne n’était chargé de s’en apercevoir**.',
          },
          {
            k: 'p',
            text: 'SupportH24 ferme ce trou. L’outil tient trois promesses, et c’est tout ce qu’il fait :',
          },
          {
            k: 'steps',
            items: [
              {
                t: 'Aucun dossier ne dort',
                d: 'Chaque client a un délai de silence toléré. Passé ce délai, une relance s’ouvre toute seule et porte le nom de quelqu’un. Si elle traîne, elle est escaladée.',
              },
              {
                t: 'Rien ne se ferme sans preuve',
                d: 'Une relance ne se referme qu’en enregistrant un échange réellement eu. On ne peut pas la faire disparaître d’un clic — c’est délibéré.',
              },
              {
                t: 'Les problèmes se voient avant la plainte',
                d: 'L’outil surveille les transactions réelles du jour et signale les anomalies avant que le client n’écrive.',
              },
            ],
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Ce que SupportH24 n’est pas',
            text: 'Ce n’est ni un CRM commercial, ni un outil de facturation, ni la console BPay. Il ne modifie jamais rien dans la base de paiement : il la lit, en lecture seule.',
          },
        ],
      },
      {
        id: 'deux-bases',
        title: 'Les deux bases de données',
        lead: 'Comprendre cette séparation évite les trois quarts des malentendus.',
        audience: 'super',
        minutes: 3,
        blocks: [
          {
            k: 'table',
            head: ['Base', 'Contient', 'SupportH24 peut'],
            rows: [
              [
                'Supabase (PostgreSQL)',
                'Dossiers, contacts, blocages, relances, comptes, réglages',
                'Lire et écrire — c’est sa base',
              ],
              [
                'bpay_bd',
                'Marchands, transactions, montants, taux, fournisseurs',
                'Lire seulement, jamais écrire',
              ],
            ],
          },
          {
            k: 'p',
            text: 'La lecture seule n’est pas une convention de politesse : la session ouverte vers `bpay_bd` est déclarée en lecture seule côté serveur MySQL, qui **refuse** toute écriture de lui-même. Aucun schéma ne décrit cette base ici, elle ne peut donc pas être migrée par erreur depuis cet outil.',
          },
          {
            k: 'note',
            tone: 'warn',
            title: 'Un client, plusieurs marchands',
            text: 'Ce que SupportH24 appelle « client » s’appelle « marchand » dans la base métier. Une même entreprise a souvent plusieurs comptes marchands — un par pays. Le rattachement se fait depuis l’écran Alertes ou l’import des marchands.',
          },
        ],
      },
      {
        id: 'roles',
        title: 'Les quatre rôles',
        lead: 'Du plus fort au plus faible. Un rang supérieur garde tous les droits des rangs inférieurs.',
        audience: 'tous',
        minutes: 3,
        blocks: [
          {
            k: 'table',
            head: ['Rôle', 'Ce qu’il ouvre en plus'],
            rows: [
              [
                'SUPER_ADMIN',
                'Seul à pouvoir activer ou couper l’analyse IA. Seul à pouvoir attribuer ou retirer ce rang.',
              ],
              [
                'ADMIN',
                'Réglages, Équipe, groupes, canaux Slack et e-mail, écran Rentabilité.',
              ],
              [
                'SUPPORT',
                'Clients, contacts, blocages, relances, alertes, imports WhatsApp.',
              ],
              ['VIEWER', 'Lecture seule sur tout ce qui précède.'],
            ],
          },
          {
            k: 'note',
            tone: 'danger',
            title: 'Deux garde-fous',
            text: 'L’application refuse de dégrader ou de désactiver le **dernier administrateur actif** — sinon plus personne ne pourrait rouvrir les réglages. Et l’écran Rentabilité refuse l’accès par l’URL directe, pas seulement en masquant l’onglet : il expose les marges de BPay.',
          },
        ],
      },
      {
        id: 'vocabulaire',
        title: 'Le vocabulaire',
        lead: 'Six mots à ne pas confondre. Tout le reste en découle.',
        audience: 'tous',
        minutes: 4,
        blocks: [
          {
            k: 'table',
            head: ['Mot', 'Ce que ça désigne exactement'],
            rows: [
              [
                'Dossier (client)',
                'Une entreprise suivie. Type : client, partenaire ou prospect.',
              ],
              [
                'Étape',
                'Où en est l’intégration dans le tunnel. Elle se change en enregistrant un contact.',
              ],
              [
                'Contact',
                'Un échange réellement eu. **Seule chose** qui remet à zéro le compteur de silence.',
              ],
              [
                'Blocage',
                'Ce qui empêche l’intégration d’avancer. A un responsable : BPay, le client, ou un tiers.',
              ],
              [
                'Relance',
                'Une tâche ouverte automatiquement quand un dossier est resté trop longtemps sans contact.',
              ],
              [
                'Alerte',
                'Une anomalie détectée sur les transactions du jour. Ne vient pas du client, mais de la base de paiement.',
              ],
            ],
          },
          {
            k: 'p',
            text: 'Le tunnel d’intégration compte six étapes, plus deux sorties de route :',
          },
          {
            k: 'ul',
            items: [
              '**Prise de contact** → **Cadrage** → **Intégration technique** → **Tests sandbox** → **Recette** → **En production**',
              'Hors tunnel : **Suspendu** (en pause) et **Perdu** (abandonné — plus aucune relance automatique).',
            ],
          },
        ],
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'quotidien',
    title: 'Le quotidien',
    goal: 'Tenir son portefeuille : lire ses priorités, enregistrer ses échanges, traiter ses relances.',
    sections: [
      {
        id: 'demarrer',
        title: 'Se connecter et régler son compte',
        lead: 'Cinq minutes une fois pour toutes.',
        audience: 'tous',
        minutes: 3,
        blocks: [
          {
            k: 'steps',
            items: [
              {
                t: 'Se connecter',
                d: 'Adresse e-mail et mot de passe reçus de votre administrateur. La session dure 30 jours et reste révocable — elle vit en base, pas dans un jeton autoporteur.',
              },
              {
                t: 'Changer son mot de passe',
                d: 'Onglet **Mon compte**. Faites-le à la première connexion : le mot de passe initial a transité par un canal que vous ne maîtrisez pas.',
              },
              {
                t: 'Activer les notifications',
                d: 'Toujours dans **Mon compte**, activez les notifications push. Elles arrivent même quand l’onglet est fermé.',
              },
            ],
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Un abonnement par appareil',
            text: 'Les notifications s’activent **par appareil et par navigateur**. Si vous travaillez sur un poste fixe et un portable, activez-les des deux côtés.',
          },
          {
            k: 'check',
            id: 'demarrage',
            title: 'Votre mise en route',
            items: [
              'Je me suis connecté',
              'J’ai changé mon mot de passe',
              'J’ai activé les notifications sur mon poste principal',
              'Je sais quel est mon rôle et ce qu’il m’ouvre',
            ],
          },
        ],
      },
      {
        id: 'tableau-de-bord',
        title: 'Lire le tableau de bord',
        lead: 'La première chose à ouvrir le matin. Il répond à une seule question : qu’est-ce qui demande mon attention aujourd’hui ?',
        audience: 'tous',
        minutes: 4,
        blocks: [
          {
            k: 'p',
            text: 'Quatre compteurs en haut : clients suivis, relances en attente, blocages ouverts, satisfaction moyenne. En dessous, deux listes.',
          },
          {
            k: 'steps',
            items: [
              {
                t: 'Relances à traiter',
                d: 'Si vous êtes support, vous ne voyez que vos clients. Si vous êtes administrateur, vous voyez toute l’équipe. C’est votre liste de travail du jour.',
              },
              {
                t: 'Portefeuille à risque',
                d: 'Les dossiers qui décrochent, triés par score. Ce n’est pas la même chose qu’une relance : un client peut être à risque sans avoir encore dépassé son délai.',
              },
            ],
          },
          {
            k: 'toggle',
            summary: 'Comment le score de risque est calculé',
            blocks: [
              {
                k: 'p',
                text: 'Un score de 0 (sain) à 100 (décrochage imminent), composé de trois signaux. Il sert à **trier** le portefeuille, jamais à décider seul.',
              },
              {
                k: 'table',
                head: ['Signal', 'Poids', 'Détail'],
                rows: [
                  [
                    'Silence',
                    'jusqu’à 45 pts',
                    'Proportionnel au dépassement du délai de l’étape',
                  ],
                  [
                    'Satisfaction déclarée',
                    'jusqu’à 30 pts',
                    'Plus elle est basse, plus le score monte',
                  ],
                  [
                    'Blocages ouverts',
                    'jusqu’à 25 pts',
                    '5 pts par blocage, plus 10 si l’un est critique',
                  ],
                ],
              },
              {
                k: 'ul',
                items: [
                  'Moins de 30 : **faible**',
                  'De 30 à 59 : **moyen**',
                  '60 et plus : **élevé**',
                ],
              },
              {
                k: 'note',
                tone: 'warn',
                title: 'Sans télémétrie produit',
                text: 'Le score ne repose que sur ce que l’équipe et le client déclarent. Un dossier avec un score bas mais un mauvais pressentiment de votre part reste un dossier à appeler.',
              },
            ],
          },
        ],
      },
      {
        id: 'contact',
        title: 'Enregistrer un contact — le geste central',
        lead: 'Si vous ne deviez retenir qu’une seule manipulation, c’est celle-ci.',
        audience: 'support',
        minutes: 5,
        blocks: [
          {
            k: 'p',
            text: 'Un contact est un échange **réellement eu** avec le client. C’est la seule chose qui remet à zéro le compteur de silence, et la seule façon de refermer une relance. D’où le fait que la saisie doive rester triviale : elle doit coûter moins cher que de l’éviter.',
          },
          {
            k: 'steps',
            items: [
              {
                t: 'Ouvrir la fiche du client',
                d: 'Depuis Clients, la relance, ou le tableau de bord.',
              },
              {
                t: 'Remplir « Ce qui s’est dit »',
                d: 'Deux phrases suffisent. Ce champ sera relu dans trois mois par quelqu’un d’autre : écrivez la décision, pas la politesse.',
              },
              {
                t: 'Choisir le canal et la date',
                d: 'WhatsApp, e-mail, appel, réunion ou autre. La date est celle de l’échange, pas celle de la saisie.',
              },
              {
                t: 'Mettre à jour l’étape si elle a bougé',
                d: 'C’est ici que le dossier avance dans le tunnel — nulle part ailleurs.',
              },
              {
                t: 'Noter la prochaine action et son échéance',
                d: 'Facultatif mais précieux : une action datée qui arrive à échéance ouvre elle-même une relance.',
              },
            ],
          },
          {
            k: 'note',
            tone: 'success',
            title: 'Effet immédiat',
            text: 'Dès l’enregistrement, la relance en cours se referme, le compteur de silence repart de zéro, et le score de risque est recalculé.',
          },
          {
            k: 'note',
            tone: 'danger',
            title: 'Le piège à éviter',
            text: 'Ne consignez jamais un échange que vous n’avez pas eu pour faire disparaître une relance. Vous ne gagnez rien — vous éteignez le seul signal qui protégeait ce dossier.',
          },
        ],
      },
      {
        id: 'relances',
        title: 'Traiter ses relances',
        lead: 'Elles s’ouvrent seules, se rappellent à vous, et ne se ferment que d’une façon.',
        audience: 'support',
        minutes: 5,
        blocks: [
          {
            k: 'p',
            text: 'Une relance naît de deux situations, et de deux seulement :',
          },
          {
            k: 'ul',
            items: [
              '**Silence dépassé** — le dossier n’a pas été contacté depuis plus longtemps que ne le tolère son étape.',
              '**Action arrivée à échéance** — une « prochaine action » datée n’a pas été traitée à temps.',
            ],
          },
          { k: 'p', text: 'Les délais tolérés par défaut, modifiables par un administrateur :' },
          {
            k: 'table',
            head: ['Étape', 'Silence toléré'],
            rows: [
              ['Prise de contact', '7 jours'],
              ['Cadrage', '7 jours'],
              ['Intégration technique', '5 jours'],
              ['Tests sandbox', '5 jours'],
              ['Recette', '5 jours'],
              ['En production', '30 jours'],
              ['Suspendu', '30 jours'],
              ['Perdu', 'aucune relance'],
            ],
            caption:
              'Plus l’intégration est active, moins on tolère de silence.',
          },
          {
            k: 'toggle',
            summary: 'Ce qui se passe si vous ne traitez pas une relance',
            blocks: [
              {
                k: 'p',
                text: 'Au bout de 48 heures par défaut, la relance est **escaladée**. Elle change de destinataire :',
              },
              {
                k: 'ol',
                items: [
                  'Vers le **référent du groupe** responsable du dossier, s’il y en a un ;',
                  'sinon vers un autre membre de ce groupe ;',
                  'sinon vers le plus ancien administrateur actif.',
                ],
              },
              {
                k: 'note',
                tone: 'info',
                title: 'Jamais à celui qui n’a pas agi',
                text: 'L’escalade ne renvoie jamais la tâche à la personne qui l’a laissée traîner — ce serait sans effet. Et remonter à un administrateur qui n’a jamais entendu parler du dossier n’est qu’un dernier recours.',
              },
            ],
          },
          {
            k: 'note',
            tone: 'warn',
            title: 'Un client jamais contacté',
            text: 'Son compteur part de sa **date de création**, pas de zéro. Sans cela, un dossier créé et oublié échapperait indéfiniment à la relance — précisément le trou que l’outil ferme.',
          },
        ],
      },
      {
        id: 'blocages',
        title: 'Suivre les blocages',
        lead: 'Ce qui empêche l’intégration d’avancer, et de quel côté.',
        audience: 'support',
        minutes: 4,
        blocks: [
          {
            k: 'p',
            text: 'Un blocage se déclare depuis la fiche client. Trois attributs comptent :',
          },
          {
            k: 'table',
            head: ['Attribut', 'Valeurs'],
            rows: [
              [
                'Responsabilité',
                'Côté BPay · Côté client · Tiers (opérateur, banque…)',
              ],
              ['Gravité', 'Faible · Moyenne · Élevée · Critique'],
              [
                'Statut',
                'À traiter · En cours · En attente du client · Résolu',
              ],
            ],
          },
          {
            k: 'p',
            text: 'L’écran **Blocages** rassemble tout ce qui est ouvert, du plus grave au plus ancien. Il fait aussi remonter les **points de friction récurrents** : un même problème chez plusieurs clients n’est plus un incident, c’est un signal produit.',
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Pourquoi l’IA normalise les catégories',
            text: 'La catégorie que vous saisissez est libre, donc irrégulière. L’IA en dérive une catégorie normalisée : sans elle, « webhooks » et « signature webhook » ne se rejoindraient jamais, et le regroupement ne verrait rien.',
          },
        ],
      },
      {
        id: 'clients',
        title: 'Le portefeuille et la fiche client',
        lead: 'Où vit tout le reste.',
        audience: 'support',
        minutes: 4,
        blocks: [
          {
            k: 'p',
            text: 'L’écran **Clients** liste les dossiers, avec recherche par nom et filtre par étape. La liste est paginée en base — depuis l’import des marchands, elle dépasse la centaine de dossiers.',
          },
          { k: 'p', text: 'La fiche d’un client réunit :' },
          {
            k: 'ul',
            items: [
              'Son identité, son responsable, son équipe et ses technologies BPay intégrées ;',
              'la **checklist de jalons** — 8 étapes types, du cadrage à la première transaction en production ;',
              'l’historique des contacts ;',
              'ses blocages ouverts et résolus ;',
              'l’import de conversations WhatsApp ;',
              'l’accès à son rapport.',
            ],
          },
          {
            k: 'toggle',
            summary: 'Les 8 jalons types d’une intégration',
            blocks: [
              {
                k: 'ol',
                items: [
                  'Réunion de cadrage tenue',
                  'Accès et clés API transmis',
                  'Premier appel API réussi',
                  'Webhooks configurés',
                  'Parcours complet en sandbox',
                  'Recette validée par le client',
                  'Accès production transmis',
                  'Première transaction en production',
                ],
              },
            ],
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Importer les marchands existants',
            text: 'Le bouton de synchronisation, sur l’écran Clients, crée un dossier de suivi pour chaque marchand de la base métier et devine son étape d’après son activité réelle. Cette estimation **n’écrase jamais** une étape fixée par un humain.',
          },
        ],
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'avance',
    title: 'Les outils qui font gagner du temps',
    goal: 'Utiliser l’import WhatsApp, la détection proactive et les rapports.',
    sections: [
      {
        id: 'whatsapp',
        title: 'Importer une conversation WhatsApp',
        lead: 'Reprendre des mois d’historique sans les relire.',
        audience: 'support',
        minutes: 5,
        blocks: [
          {
            k: 'p',
            text: 'L’essentiel du suivi BPay se joue dans des groupes WhatsApp. L’import récupère cette matière et l’IA en tire ce qui compte : blocages, décisions, prochaines actions.',
          },
          {
            k: 'steps',
            items: [
              {
                t: 'Exporter la conversation depuis WhatsApp',
                d: 'Menu du groupe → Exporter la discussion → Sans les médias.',
              },
              {
                t: 'Déposer le fichier sur la fiche client',
                d: 'Section « Importer une conversation WhatsApp ».',
              },
              {
                t: 'Choisir le périmètre d’analyse',
                d: 'Le dernier jour par défaut. Le coût est annoncé **avant** que vous ne lanciez l’analyse.',
              },
              {
                t: 'Relire ce que l’IA propose',
                d: 'Les blocages détectés sont rattachés au dossier, avec leur origine — vous voyez ce qui vient d’une conversation et ce qui a été saisi à la main.',
              },
            ],
          },
          {
            k: 'note',
            tone: 'success',
            title: 'Vous ne payez jamais deux fois',
            text: 'L’outil retient une empreinte du dernier message importé. Au prochain export du même groupe, **seuls les messages nouveaux** sont repris. Réimporter le même fichier ne coûte rien et ne crée aucun doublon.',
          },
          {
            k: 'toggle',
            summary: 'Ordres de grandeur des coûts',
            blocks: [
              {
                k: 'table',
                head: ['Opération', 'Coût approximatif'],
                rows: [
                  ['Import hebdomadaire, ~100 messages', '0,05 $'],
                  ['Reprise d’historique, 2 000 messages', '0,30 $'],
                  ['Rédaction d’un message proactif', '0,03 $'],
                  ['Regroupement des catégories, lot de 40', '0,02 $'],
                ],
              },
              {
                k: 'p',
                text: 'Si l’analyse IA est coupée, l’import continue de fonctionner : les conversations restent importées et conservées, seule l’analyse est suspendue.',
              },
            ],
          },
        ],
      },
      {
        id: 'alertes',
        title: 'La détection proactive',
        lead: 'Voir le problème avant que le client n’écrive.',
        audience: 'support',
        minutes: 6,
        blocks: [
          {
            k: 'p',
            text: 'L’outil surveille les transactions **du jour** dans la base de paiement et signale cinq familles d’anomalies. La fenêtre est toujours la journée en cours : certains détecteurs consultent l’historique, mais uniquement pour savoir ce qui est normal.',
          },
          {
            k: 'table',
            head: ['Anomalie', 'Ce qui la déclenche'],
            rows: [
              [
                'Transactions figées',
                'Des paiements bloqués depuis plus de 30 minutes',
              ],
              [
                'Dérive du taux d’échec',
                'Le taux du jour dépasse d’au moins 15 points l’habitude du marchand sur 7 jours',
              ],
              [
                'Panne opérateur',
                'L’échec se concentre sur un mode de paiement ou un fournisseur, chez plusieurs marchands',
              ],
              [
                'Callback non délivré',
                'Au moins 10 paiements réussis dont la notification n’est jamais partie',
              ],
              [
                'URL de callback absente',
                'Du trafic arrive alors qu’aucune URL n’est configurée',
              ],
            ],
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Pourquoi comparer à l’habitude plutôt qu’à un seuil',
            text: 'Sur du mobile money, 40 % d’échecs peut être la normale d’un marchand et une catastrophe pour un autre. Un seuil absolu produirait du bruit chez les uns et du silence chez les autres.',
          },
          {
            k: 'p',
            text: 'Distinguer une **panne opérateur** d’un problème d’intégration est ce qui évite d’envoyer un message accusant à tort le marchand — et permet de prévenir d’un coup tous ceux qui sont touchés.',
          },
          {
            k: 'steps',
            items: [
              {
                t: 'Lire l’alerte et ses chiffres',
                d: 'Chaque alerte porte les faits bruts qui l’ont déclenchée.',
              },
              {
                t: 'La rattacher à un dossier si besoin',
                d: 'C’est ici que se fait le lien compte marchand → dossier de suivi.',
              },
              {
                t: 'Faire rédiger un message par l’IA',
                d: 'Un brouillon d’explication est proposé à partir des faits. **À relire avant envoi** — il n’est jamais envoyé tout seul.',
              },
              {
                t: 'Marquer l’alerte traitée ou écartée',
                d: 'Une alerte écartée le reste, même après un nouveau balayage.',
              },
            ],
          },
          {
            k: 'toggle',
            summary: 'Le temps réel, concrètement',
            blocks: [
              {
                k: 'p',
                text: 'Une sonde légère interroge la base toutes les 30 secondes et pose une seule question : l’état a-t-il changé ? Le balayage complet, plus coûteux, n’est déclenché que si la réponse est oui — ou toutes les 5 minutes de toute façon, car certaines anomalies n’apparaissent qu’avec le temps.',
              },
              {
                k: 'p',
                text: 'La page se rafraîchit d’elle-même quand une nouvelle anomalie apparaît. Le point vert « Surveillance active » indique que le flux est bien connecté.',
              },
            ],
          },
        ],
      },
      {
        id: 'rentabilite',
        title: 'La balance financière',
        lead: 'Quel marchand dégage un bénéfice, lequel en coûte, et pourquoi.',
        audience: 'admin',
        minutes: 7,
        blocks: [
          {
            k: 'p',
            text: 'L’écran **Rentabilité** se lit comme un compte de résultat : un total consolidé en haut, puis la balance ligne à ligne, marchand par marchand. Tout part de la **transaction** — il n’y a pas de produit vendu ici, seulement des paiements sur lesquels BPay prélève une commission. Le classement se fait donc sur le **bénéfice net**, jamais sur le volume brassé : un marchand peut figurer dans les premiers au montant encaissé et perdre de l’argent à chaque transaction.',
          },
          {
            k: 'table',
            head: ['Ligne du compte de résultat', 'Ce qu’elle représente'],
            rows: [
              [
                'Commissions sur transactions',
                'Ce que le marchand a payé sur chacune de ses transactions abouties',
              ],
              [
                '− Coût des agrégateurs',
                'Ce que BPay reverse à intouch, pixel et les autres',
              ],
              ['= Marge brute', 'Ce qui reste avant nos propres charges'],
              [
                '− Charges de support',
                'L’effort de suivi consommé dans SupportH24, valorisé',
              ],
              ['= Bénéfice net', 'La ligne sur laquelle se fait le classement'],
            ],
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Conventions comptables',
            text: 'Les montants négatifs s’écrivent entre parenthèses et en rouge : `(1 042 442)` se repère de loin là où un signe moins se confond avec ses voisins. Un filet simple surmonte un sous-total, un filet double le résultat.',
          },
          {
            k: 'p',
            text: 'Quatre exercices sont proposés — **jour, semaine, mois, année** — et les flèches permettent de feuilleter les périodes précédentes. Chaque période est comparée à celle qui la précède. Pour une période en cours, la comparaison ne porte que sur le même nombre de jours écoulés : sans quoi un mois entamé de trois jours se comparerait à un mois complet, et tous les débuts de mois ressembleraient à un effondrement.',
          },
          {
            k: 'p',
            text: 'Cliquer sur une ligne la déplie en sous-compte : les indicateurs du marchand, la répartition par agrégateur — c’est là qu’on voit d’où vient la marge, ou pourquoi elle n’existe pas — et **les causes chiffrées** de la sous-performance.',
          },
          {
            k: 'toggle',
            summary: 'Les causes que l’écran sait nommer',
            blocks: [
              {
                k: 'ul',
                items: [
                  '**Marge négative** — le tarif facturé ne couvre pas le coût de l’agrégateur. Chaque transaction creuse la perte.',
                  '**Marge écrasée** — il reste moins d’un tiers de point entre ce qu’on facture et ce qu’on reverse.',
                  '**Taux d’échec** — la réussite est nettement sous la médiane du portefeuille.',
                  '**Tarification sous la médiane**, **transactions à 0 %**, **panier faible**, **volume insuffisant**.',
                  '**Activité en recul**, **compte dormant**, **compte gelé**.',
                  '**Coût de support disproportionné**, **intégration inachevée**, **URL de callback absente**.',
                ],
              },
              {
                k: 'p',
                text: 'Les seuils se comparent toujours à la **médiane du portefeuille**, jamais à un absolu : sur du mobile money, 40 % d’échecs est la normale d’un marchand et la catastrophe d’un autre.',
              },
            ],
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Le bouton Hypothèses',
            text: 'Il rejoue la balance en direct : changez le coût d’une unité de support ou le taux agrégateur supposé, et les totaux comme les rangs se recalculent sous vos yeux. C’est délibéré — l’hypothèse est montrée plutôt qu’enterrée dans le code.',
          },
          {
            k: 'note',
            tone: 'warn',
            title: 'Deux limites à connaître',
            text: 'La marge est calculée **avant** les charges de structure de BPay (infrastructure, licences, impayés), qui ne sont pas dans la base. Et le taux agrégateur n’est relevé que pour une partie des fournisseurs : le reste suit l’hypothèse réglable, et la part non couverte est affichée en clair.',
          },
          {
            k: 'toggle',
            summary: 'Pourquoi l’historique doit être « repris » une fois',
            blocks: [
              {
                k: 'p',
                text: 'Agréger la table des transactions à la volée coûte environ 3 secondes sur trente jours et se fait interrompre par la base au-delà de quatre-vingt-dix : aucune vue par mois ou par année n’était possible en lecture directe.',
              },
              {
                k: 'p',
                text: 'Les journées sont donc recopiées une fois dans notre propre base. Comme une journée close ne change plus, elle se calcule une seule fois et se relit ensuite instantanément ; seuls les deux derniers jours sont resynchronisés à l’ouverture de l’écran.',
              },
              {
                k: 'code',
                caption: 'Reprendre deux ans d’activité — à ne faire qu’une fois',
                lines: ['npm run rentabilite:backfill -- 24'],
              },
            ],
          },
        ],
      },
      {
        id: 'rapport',
        title: 'Le rapport client',
        lead: 'Ce qu’on présente au client, ou à sa propre direction.',
        audience: 'support',
        minutes: 3,
        blocks: [
          {
            k: 'p',
            text: 'Depuis la fiche d’un client, le rapport récapitule les blocages sur une période : combien ont été résolus, en combien de temps en moyenne, lequel a duré le plus longtemps, lesquels restent ouverts. Il les ventile par responsabilité et par catégorie.',
          },
          {
            k: 'ul',
            items: [
              'Périodes : 30 derniers jours, 90 jours, 12 mois, ou depuis le début.',
              'Origine : toutes, issus des conversations WhatsApp, ou saisis par l’équipe.',
              'Le bouton d’impression sort un A4 propre, sans navigation.',
            ],
          },
          {
            k: 'note',
            tone: 'info',
            title: 'Points critiques',
            text: 'Le rapport isole les points critiques du dossier — ce qui a réellement coûté du temps. C’est la section à préparer avant un comité de suivi.',
          },
        ],
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'administrer',
    title: 'Administrer',
    goal: 'Gérer l’équipe, les canaux d’alerte et l’exploitation courante.',
    sections: [
      {
        id: 'equipe',
        title: 'Équipe et groupes',
        lead: 'Qui suit quoi, et vers qui remonte ce qui traîne.',
        audience: 'admin',
        minutes: 4,
        blocks: [
          {
            k: 'p',
            text: 'Un **groupe** est une équipe nommée. Il sert à deux choses : répartir les dossiers, et savoir vers qui escalader une relance restée sans suite.',
          },
          {
            k: 'ul',
            items: [
              'Chaque groupe a **un référent** — c’est lui qui reçoit les escalades.',
              'Un dossier peut avoir un responsable individuel **et** une équipe. L’équipe sert de filet.',
              'L’identifiant Slack d’un membre permet de le mentionner nommément dans les alertes.',
            ],
          },
          {
            k: 'code',
            caption: 'Créer un administrateur en ligne de commande',
            lines: [
              'npm run admin -- prenom.nom@bpay.com "Prénom Nom"',
              'npm run admin -- prenom.nom@bpay.com "Prénom Nom" --super',
            ],
          },
          {
            k: 'note',
            tone: 'danger',
            title: 'Sur un compte existant, la commande réinitialise',
            text: 'Elle change le mot de passe et ferme **toutes** les sessions ouvertes. Le nouveau mot de passe est affiché une seule fois : ensuite il n’existe qu’en version hachée.',
          },
        ],
      },
      {
        id: 'reglages',
        title: 'Réglages : Slack, e-mail, IA',
        lead: 'Aucun canal n’est actif par défaut.',
        audience: 'admin',
        minutes: 5,
        blocks: [
          {
            k: 'p',
            text: 'Tant qu’aucun canal n’est configuré, les notifications correspondantes restent inertes — l’outil fonctionne, il ne parle simplement à personne.',
          },
          {
            k: 'toggle',
            summary: 'Slack : webhook ou jeton de bot',
            blocks: [
              {
                k: 'p',
                text: 'Le canal d’un **Incoming Webhook** est figé à sa création. Pour en changer, il faut créer un nouveau webhook dans Slack — ou passer au **jeton de bot**, qui permet de choisir le canal depuis les Réglages.',
              },
              {
                k: 'note',
                tone: 'warn',
                title: 'Valider une URL publie un message',
                text: 'Un webhook ne peut être vérifié qu’en publiant. Enregistrer une URL envoie donc un message de confirmation dans le canal. C’est normal.',
              },
              {
                k: 'p',
                text: 'Les jetons sont chiffrés en base (AES-256-GCM) et ne sont jamais stockés en clair.',
              },
            ],
          },
          {
            k: 'toggle',
            summary: 'L’interrupteur IA',
            blocks: [
              {
                k: 'p',
                text: 'Actif par défaut. **Seul un SUPER_ADMIN** peut le couper. Coupée, l’application continue de fonctionner entièrement : les conversations restent importées et conservées, la détection d’anomalies tourne, les alertes Slack partent, les rapports se génèrent. Seuls les appels au modèle sont bloqués — aucune dépense n’est alors possible.',
              },
            ],
          },
          {
            k: 'p',
            text: 'Le niveau de gravité à partir duquel une alerte part, et le mode de mention (personne, @here, @channel, ou chaque administrateur nommément), se règlent également ici.',
          },
        ],
      },
      {
        id: 'exploitation',
        title: 'Exploitation courante',
        lead: 'Les commandes qu’un administrateur finit par connaître par cœur.',
        audience: 'admin',
        minutes: 4,
        blocks: [
          {
            k: 'code',
            caption: 'Vérifications — gratuites, aucun appel payant',
            lines: [
              'npm run check          toute la suite',
              'npm run typecheck      typage seul',
              'npm run smoke          toutes les pages répondent',
            ],
          },
          {
            k: 'code',
            caption: 'Détection proactive',
            lines: [
              'npm run scan           balayage manuel des anomalies du jour',
            ],
          },
          {
            k: 'p',
            text: 'Le balayage automatique passe par une route protégée par `CRON_SECRET`, à planifier toutes les 30 minutes. Le bouton de balayage manuel, sur l’écran Relances, fait la même chose à la demande.',
          },
          {
            k: 'note',
            tone: 'danger',
            title: 'Après tout changement de schéma',
            text: 'Redémarrez le serveur. Il garde en mémoire le client de base de données chargé au démarrage, et les pages touchant aux nouvelles tables renverraient une erreur 500 trompeuse.',
          },
          {
            k: 'note',
            tone: 'warn',
            title: 'Aucun mot de passe dans les fichiers suivis',
            text: 'Tout vit dans `.env`, qui n’est jamais versionné. Un mot de passe committé reste dans l’historique même après suppression — la seule vraie correction est de le renouveler.',
          },
        ],
      },
    ],
  },

  // ------------------------------------------------------------------
  {
    id: 'pratique',
    title: 'Mise en pratique',
    goal: 'Savoir quoi faire dans les situations qui reviennent.',
    sections: [
      {
        id: 'scenarios',
        title: 'Cinq situations et la marche à suivre',
        lead: 'À relire une fois, puis à garder sous la main.',
        audience: 'support',
        minutes: 7,
        blocks: [
          {
            k: 'toggle',
            summary: '« Le client dit que ses paiements n’arrivent pas chez lui »',
            blocks: [
              {
                k: 'ol',
                items: [
                  'Ouvrir **Alertes** et chercher son nom : une alerte « callback non délivré » ou « URL de callback absente » explique le symptôme à elle seule.',
                  'Si rien, vérifier les transactions figées — l’argent peut être en vol plutôt que perdu.',
                  'Répondre au client avec les chiffres de l’alerte, pas avec une supposition.',
                  'Déclarer un blocage sur sa fiche, côté BPay ou côté client selon ce qu’on trouve.',
                  'Enregistrer le contact.',
                ],
              },
            ],
          },
          {
            k: 'toggle',
            summary: '« Je reprends un dossier que je ne connais pas »',
            blocks: [
              {
                k: 'ol',
                items: [
                  'Lire l’historique des contacts de la fiche, du plus récent au plus ancien.',
                  'Regarder la checklist de jalons : elle dit où en est réellement l’intégration.',
                  'Ouvrir le rapport sur 90 jours pour voir ce qui a coûté du temps.',
                  'Vérifier les blocages encore ouverts.',
                  'Prendre contact, puis enregistrer ce contact en fixant une prochaine action datée.',
                ],
              },
            ],
          },
          {
            k: 'toggle',
            summary: '« Beaucoup d’échecs ce matin, chez plusieurs clients »',
            blocks: [
              {
                k: 'ol',
                items: [
                  'Ouvrir **Alertes** : si une « panne opérateur » est signalée, ce n’est l’intégration d’aucun d’entre eux.',
                  'Regarder le nombre de marchands touchés — il dit l’ampleur.',
                  'Faire rédiger un message par l’IA à partir des faits, le relire, et prévenir les marchands concernés.',
                  'Ne pas déclarer de blocage côté client : la responsabilité est « tiers ».',
                ],
              },
            ],
          },
          {
            k: 'toggle',
            summary: '« Une relance a été escaladée vers moi »',
            blocks: [
              {
                k: 'ol',
                items: [
                  'Elle vous arrive parce qu’elle est restée sans suite 48 heures, pas parce qu’elle vous était destinée.',
                  'Contacter le client vous-même, ou vous assurer que le responsable le fait aujourd’hui.',
                  'Dans les deux cas, la relance ne se ferme qu’en enregistrant le contact.',
                ],
              },
            ],
          },
          {
            k: 'toggle',
            summary: '« Ce marchand nous rapporte-t-il de l’argent ? »',
            blocks: [
              {
                k: 'ol',
                items: [
                  'Ouvrir **Rentabilité** (administrateurs) et choisir l’exercice : mois pour une décision courante, année pour une tendance.',
                  'Filtrer sur **Déficitaires** pour voir d’un coup ceux qui coûtent.',
                  'Lire le bénéfice net, pas le montant encaissé.',
                  'Cliquer sur la ligne : les causes chiffrées disent **pourquoi**.',
                  'Vérifier la couverture du taux agrégateur avant de conclure — si elle est basse, le chiffre repose sur une hypothèse.',
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'memo',
        title: 'Aide-mémoire',
        lead: 'Les six règles qui évitent la plupart des erreurs.',
        audience: 'tous',
        minutes: 2,
        blocks: [
          {
            k: 'ol',
            items: [
              'Une relance ne se ferme qu’en **enregistrant un contact réel**.',
              'L’étape d’un dossier se change **en enregistrant un contact**, pas ailleurs.',
              'Un contact non enregistré n’existe pas : le compteur de silence continue de courir.',
              'Une alerte vient de la **base de paiement**, pas du client. Elle arrive avant la plainte.',
              'Un message rédigé par l’IA se **relit avant d’être envoyé**. Il ne part jamais seul.',
              'SupportH24 ne modifie **jamais** la base de paiement. Il la lit.',
            ],
          },
          {
            k: 'check',
            id: 'formation',
            title: 'Votre progression dans la formation',
            items: [
              'Je sais à quoi sert l’outil et ce qu’il ne fait pas',
              'Je connais les six étapes du tunnel',
              'Je sais enregistrer un contact',
              'Je sais pourquoi une relance s’est ouverte et comment la fermer',
              'Je sais déclarer un blocage et choisir sa responsabilité',
              'Je sais importer une conversation WhatsApp',
              'Je sais lire une alerte et la traiter',
              'Je sais où trouver le rapport d’un client',
            ],
          },
        ],
      },
    ],
  },
]

// ------------------------------------------------------------------ Dérivés

/**
 * Le guide tel que le verra un lecteur donné.
 *
 * Les sections réservées sont retirées, et une partie qui n'aurait plus de
 * section disparaît avec elles : un titre de partie suivi de rien annoncerait
 * qu'il manque quelque chose, ce qui est exactement l'inverse du but.
 */
export function guideFor(includeRestricted: boolean): Part[] {
  if (includeRestricted) return GUIDE
  return GUIDE.map((part) => ({
    ...part,
    sections: part.sections.filter((section) => !isRestricted(section)),
  })).filter((part) => part.sections.length > 0)
}

export function sectionsOf(parts: Part[]): Section[] {
  return parts.flatMap((part) => part.sections)
}

export function minutesOf(parts: Part[]): number {
  return sectionsOf(parts).reduce((sum, section) => sum + section.minutes, 0)
}

export const ALL_SECTIONS: Section[] = sectionsOf(GUIDE)

export const TOTAL_MINUTES = minutesOf(GUIDE)

/** Texte brut d'une section, pour la recherche. Les blocs imbriqués comptent. */
export function sectionText(section: Section): string {
  const walk = (blocks: Block[]): string =>
    blocks
      .map((block) => {
        switch (block.k) {
          case 'p':
            return block.text
          case 'ul':
          case 'ol':
            return block.items.join(' ')
          case 'steps':
            return block.items.map((i) => `${i.t} ${i.d}`).join(' ')
          case 'note':
            return `${block.title} ${block.text}`
          case 'table':
            return [...block.head, ...block.rows.flat(), block.caption ?? ''].join(' ')
          case 'code':
            return [...block.lines, block.caption ?? ''].join(' ')
          case 'toggle':
            return `${block.summary} ${walk(block.blocks)}`
          case 'check':
            return `${block.title} ${block.items.join(' ')}`
        }
      })
      .join(' ')

  return `${section.title} ${section.lead} ${walk(section.blocks)}`.toLowerCase()
}
