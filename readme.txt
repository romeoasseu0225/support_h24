================================================================================
SupportH24 — aide-mémoire des commandes
================================================================================

Suivi des intégrations clients et partenaires BPay : avancement, blocages,
satisfaction, relances et détection proactive d'anomalies de transactions.

Toutes les commandes se lancent depuis le dossier du projet :
  cd "D:/Work/htdocs/Nouveau dossier (5)/bpay-support"


--------------------------------------------------------------------------------
COMPTES ET RÔLES
--------------------------------------------------------------------------------

Pour créer d'autres super administrateurs :

  npm run admin -- prenom.nom@bpay.com "Prénom Nom" --super

Pour un administrateur ordinaire (sans --super) :

  npm run admin -- prenom.nom@bpay.com "Prénom Nom"

Sur un compte existant, la commande RÉINITIALISE le mot de passe et ferme
toutes ses sessions ouvertes. Le mot de passe est généré (environ 120 bits) et
affiché UNE SEULE FOIS : il n'existe ensuite qu'en version hachée.

Les quatre rôles, du plus fort au plus faible :

  SUPER_ADMIN   Seul habilité à activer ou couper l'analyse IA.
                Seul à pouvoir attribuer ou retirer ce rang.
  ADMIN         Réglages, équipe, groupes, canaux Slack.
  SUPPORT       Clients, contacts, blocages, relances.
  VIEWER        Lecture seule.

Un super administrateur garde tous les droits des rangs inférieurs.
L'application refuse de dégrader ou désactiver le dernier administrateur actif.


--------------------------------------------------------------------------------
DÉMARRER
--------------------------------------------------------------------------------

  npm install
  cp .env.example .env        puis renseigner les valeurs
  npm run db:push             créer les tables
  npm run seed                jalons, délais de relance, compte admin
  npm run dev                 http://localhost:3000

Sur un autre port :

  npm run dev -- -p 3001

Attention : si vous changez de port, mettez APP_URL à jour dans .env — cette
valeur sert à construire les liens des messages Slack et du portail client.


--------------------------------------------------------------------------------
VÉRIFICATIONS
--------------------------------------------------------------------------------

  npm run check           toute la suite (gratuit, aucun appel payant)
  npm run typecheck       typage seul

  npm run check:ai        valide la clé Anthropic — APPEL PAYANT, environ 0,03 $
                          volontairement hors de « check » pour qu'un contrôle
                          de routine ne coûte jamais rien

Vérifications ciblées : check:whatsapp, check:webhook, check:slack,
check:import, check:groups, check:detectors, check:proactive, check:alerting,
check:ai-toggle, check:rapport, smoke


--------------------------------------------------------------------------------
DÉTECTION PROACTIVE
--------------------------------------------------------------------------------

  npm run scan            balayage manuel des anomalies du jour

Balayage automatique — la route est protégée par CRON_SECRET (dans .env) :

  curl -X POST -H "Authorization: Bearer <CRON_SECRET>" ^
    http://localhost:3000/api/cron/scan

À planifier sous Windows, toutes les 30 minutes :

  schtasks /create /tn "SupportH24 scan" /sc minute /mo 30 /tr ^
    "curl -X POST -H \"Authorization: Bearer <CRON_SECRET>\" http://localhost:3000/api/cron/scan"

La détection ne porte que sur les transactions du jour (created_at >= CURDATE()).


--------------------------------------------------------------------------------
SLACK
--------------------------------------------------------------------------------

  npm run slack:configure -- "https://hooks.slack.com/services/..."
  npm run slack:configure -- "xoxb-..."          jeton de bot
  npm run slack:configure -- "<url>" --off       enregistrer sans activer

  npm run slack:test                             envoie une alerte de démonstration
  npm run check:webhook -- "<url>"               valider une URL sans rien enregistrer

Un Incoming Webhook ne peut être validé qu'en publiant : enregistrer une URL
envoie donc un message de confirmation dans le canal. C'est normal.

Le canal d'un webhook est figé à sa création. Pour en changer, il faut créer un
nouveau webhook dans Slack et recoller l'URL — ou passer au jeton de bot, qui
permet de choisir le canal depuis les Réglages.


--------------------------------------------------------------------------------
BASES DE DONNÉES
--------------------------------------------------------------------------------

  npm run db:push         appliquer le schéma Prisma
  npm run db:status       tables et volumétrie
  npm run db:connections  état des connexions MySQL

Deux bases, à ne pas confondre :

  support_management_db   propriété de cette application, gérée par Prisma.
  bpay_bd                 base métier, accédée en LECTURE SEULE pour la
                          détection proactive. Aucun schéma Prisma ne la
                          décrit : elle ne peut pas être migrée depuis ici,
                          et la session MySQL est ouverte en lecture seule.

Après tout changement de schéma, REDÉMARREZ le serveur de développement : il
garde en mémoire le client Prisma chargé au démarrage, et les pages touchant
aux nouvelles tables renverraient une erreur 500 trompeuse.


--------------------------------------------------------------------------------
ANALYSE IA
--------------------------------------------------------------------------------

Active par défaut. Seul un SUPER_ADMIN peut la couper, depuis Réglages.

Coupée, l'application continue de fonctionner entièrement : les conversations
restent importées et conservées, la détection d'anomalies tourne, les alertes
Slack partent, les rapports se génèrent. Seuls les appels au modèle sont
bloqués — aucune dépense n'est alors possible.

Ordres de grandeur (Claude Opus 5, 5 $ / 25 $ par million de tokens) :

  Import hebdomadaire, environ 100 messages     ~0,05 $
  Reprise d'historique, 2 000 messages          ~0,30 $
  Rédaction d'un message proactif               ~0,03 $
  Regroupement des catégories, lot de 40        ~0,02 $

Le périmètre d'analyse est réglable à chaque import (dernier jour par défaut) et
le coût est annoncé AVANT que vous ne lanciez l'analyse.


--------------------------------------------------------------------------------
SECRETS
--------------------------------------------------------------------------------

Tout vit dans .env, qui n'est jamais versionné :

  DATABASE_URL         MySQL Azure
  BPAY_DB_NAME         base métier en lecture seule
  ANTHROPIC_API_KEY    analyse IA
  ENCRYPTION_KEY       chiffrement des jetons Slack (AES-256-GCM)
  SESSION_SECRET       cookies de session
  CRON_SECRET          route de balayage automatique
  APP_URL              liens dans les messages Slack

NE METTEZ AUCUN MOT DE PASSE dans README.md ni dans ce fichier : ils sont suivis
par git et partent sur GitLab. Un mot de passe committé reste dans l'historique
même après suppression — la seule vraie correction est de le renouveler.
