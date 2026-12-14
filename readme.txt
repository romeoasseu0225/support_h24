================================================================================
SupportH24 — aide-mémoire des commandes
================================================================================

Suivi des intégrations clients et partenaires BPay : avancement, blocages,
satisfaction, relances et détection proactive d'anomalies de transactions.

Toutes les commandes se lancent depuis le dossier du projet :
  cd "D:/Work/htdocs/Nouveau dossier (5)/bpay-support"

Ce fichier est SUIVI PAR GIT et part sur GitLab : n'y recopiez jamais la
sortie de `npm run admin`, elle contient un mot de passe en clair.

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
  npm run db:deploy           créer les tables (migrations)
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
check:ai-toggle, check:rapport, check:rentabilite, smoke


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
RENTABILITÉ
--------------------------------------------------------------------------------

Onglet « Rentabilité » : une balance financière. Compte de résultat consolidé,
puis la balance ligne à ligne, marchand par marchand, avec pour ceux qui sont
déficitaires les raisons chiffrées.

RÉSERVÉ AUX ADMINISTRATEURS (ADMIN et SUPER_ADMIN). L'écran montre les marges
de BPay et les taux reversés à ses agrégateurs, pas seulement l'activité d'un
client. La page refuse l'accès elle-même : masquer l'onglet ne suffirait pas,
l'URL reste devinable.

  npm run check:rentabilite         périodes + modèle + balance réelle
  npm run rentabilite:backfill -- 24  reprendre 24 mois d'historique

À INSTALLER UNE FOIS

  npm run rentabilite:backfill -- 24

Sans cette reprise, l'écran est vide et le dit. L'opération dure environ trois
minutes et n'est à refaire que pour remonter plus loin dans le temps.

CE QUE MESURE L'ÉCRAN

Il n'y a pas de produit vendu ici, seulement des TRANSACTIONS sur lesquelles
BPay prélève une commission. Tout le vocabulaire de l'écran part de là.

Attention à `transactions.fraistransaction` : malgré son nom, ce n'est pas un
montant mais un TAUX EN POURCENTAGE (1,6 · 1,9 · 3,2 …). La commission vaut
donc `transacmontant × fraistransaction / 100`.

Le compte de résultat :

  Commissions sur transactions   prélevées sur les transactions abouties
  − Coût des agrégateurs         reversé à intouch, pixel et les autres
  = Marge brute
  − Charges de support           effort consommé dans SupportH24, valorisé
  = Bénéfice net                 le classement se fait sur cette ligne

Conventions comptables : montants négatifs entre parenthèses et en rouge,
filet simple au-dessus d'un sous-total, filet double au-dessus du résultat.

Les taux agrégateurs viennent du dernier relevé de
`provider_balance_snapshots` (aujourd'hui : intouch et pixel, soit environ
80 % du montant encaissé). Le reste est estimé au taux réglable à l'écran, et
la part non couverte est affichée. Les charges de structure de BPay
— infrastructure, licences, impayés — ne sont pas dans la base et n'entrent
donc pas dans ces marges.

Les charges de support comptent les échanges, blocages, relances et alertes de
la période, en « unités d'effort » (une unité ≈ une demi-heure). Le prix de
l'unité se règle depuis le bouton « Hypothèses » : la balance se rejoue
immédiatement, sans recharger la page. Tant que l'équipe ne consigne pas ses
échanges, cette ligne reste proche de zéro — c'est un manque de données, pas
une absence de coût.

Une entreprise ayant plusieurs comptes marchands (un par pays) pour un seul
dossier, la charge du dossier est répartie au prorata des transactions plutôt
que comptée en entier sur chaque compte.

EXERCICES : JOUR, SEMAINE, MOIS, ANNÉE

Les flèches feuillettent les périodes. Chaque période est comparée à celle qui
la précède. Pour une période EN COURS, la comparaison ne porte que sur le même
nombre de jours écoulés : sans cela, un mois entamé de trois jours se
comparerait à un mois complet et tous les débuts de mois ressembleraient à un
effondrement.

POURQUOI UN AGRÉGAT QUOTIDIEN LOCAL

Agréger `transactions` à la volée coûte ~3 s sur trente jours, ~7 s sur
soixante, et dépasse le plafond d'exécution de 15 s au-delà de quatre-vingt-dix.
Une année en lecture directe était donc impossible.

Les journées sont recopiées une fois dans la table `MerchantDaily` de NOTRE
base. Une journée close ne changeant plus, elle se calcule une seule fois et se
relit ensuite en quelques millisecondes. Seuls les deux derniers jours sont
resynchronisés, et uniquement quand la période affichée les contient :
feuilleter un mois de l'an dernier ne touche pas la production.

Le coût agrégateur n'est PAS figé dans cette table : il se recalcule à la
lecture avec les taux du moment. Le figer le rendrait faux dès la première
renégociation.

PIÈGE CONNU

`marchands.service_status` ressemble à un indicateur d'activité mais n'en est
pas un : les 25 marchands qui produisent réellement du trafic sont TOUS à 0,
et aucun compte à 1 n'a la moindre transaction. Seul `freezes` indique un
compte gelé. S'y fier signalait tout le portefeuille comme coupé.


--------------------------------------------------------------------------------
GUIDE DE FORMATION
--------------------------------------------------------------------------------

Onglet « Guide » : le support de formation complet, ouvert à TOUS LES RÔLES —
y compris VIEWER. Le réserver aux administrateurs reviendrait à le cacher à
ceux qu'il forme.

Sommaire latéral avec suivi de lecture, recherche plein texte, blocs
dépliables, et cases à cocher dont la progression reste dans le navigateur du
lecteur (rien ne remonte, personne n'est noté).

Pour produire le PDF distribuable :

  npm run guide:pdf                       public/guide-supporth24.pdf
  npm run guide:pdf -- chemin/vers.pdf    autre destination

La conversion passe par Chrome en mode sans interface, déjà présent sur les
postes ; aucune dépendance PDF n'est installée. Si Chrome n'est pas trouvé,
renseignez CHROME_PATH, ou ouvrez le .html produit à côté et imprimez-le
(Ctrl+P) — la mise en page A4 est déjà prête.

Le contenu du PDF et celui de l'écran viennent du MÊME fichier
(src/lib/guide/content.ts). Deux rédactions séparées auraient divergé dès la
première correction, et c'est le PDF — distribué, imprimé — qui aurait survécu
à l'erreur. Corrigez le contenu à un seul endroit, puis régénérez.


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

  npm run db:migrate      créer une migration après un changement de schéma
  npm run db:deploy       appliquer les migrations (prod, CI)
  npm run db:migrate:status  ce qui est appliqué et ce qui reste
  npm run db:status       tables et volumétrie
  npm run db:connections  état des connexions PostgreSQL

CHANGER LE SCHÉMA : LA SEULE PROCÉDURE

  1. modifier prisma/schema.prisma
  2. npm run db:migrate -- --name ce_que_ca_fait
  3. RELIRE le SQL généré dans prisma/migrations/<horodatage>_ce_que_ca_fait/
  4. committer le schéma ET la migration ensemble
  5. en production : npm run db:deploy (ou l'étage « migrer » du pipeline)

`migrate deploy` n'invente rien : il applique, dans l'ordre, les fichiers SQL
déjà relus en revue. Il ne compare pas le schéma à la base et ne proposera
jamais de supprimer une colonne de lui-même.

  npm run db:push         PROTOTYPAGE LOCAL UNIQUEMENT

`db push` fait l'inverse : il compare le schéma à la base et la réaligne, sans
laisser de trace. Un champ retiré du schéma par erreur devient une colonne
supprimée — et il n'y a aucun fichier à relire pour s'en apercevoir. Il n'est
DANS AUCUN pipeline, et ne doit jamais y entrer.

La base a été baselinée le 3 septembre 2026 : `prisma/migrations/0_init`
décrit l'état existant et a été marqué comme déjà appliqué, sans être exécuté.
C'est ce qui permet à `migrate deploy` de fonctionner sur une base qui
préexistait à l'historique de migrations.

Deux bases, à ne pas confondre :

  Supabase (PostgreSQL)   propriété de cette application, gérée par Prisma.
  bpay_bd                 base métier, accédée en LECTURE SEULE pour la
                          détection proactive. Aucun schéma Prisma ne la
                          décrit : elle ne peut pas être migrée depuis ici,
                          et la session MySQL est ouverte en lecture seule.

Après tout changement de schéma, REDÉMARREZ le serveur de développement : il
garde en mémoire le client Prisma chargé au démarrage, et les pages touchant
aux nouvelles tables renverraient une erreur 500 trompeuse.


--------------------------------------------------------------------------------
SANS HTTPS : LE COOKIE DE SESSION ET LE DRAPEAU SECURE
--------------------------------------------------------------------------------

Symptome : la connexion semble reussir, puis CHAQUE clic renvoie vers /login.

Cause : un cookie portant le drapeau `Secure` est REFUSE par le navigateur
quand il arrive sur du HTTP simple. La session est bien creee en base, le
cookie est jete, et la page suivante n'a plus de session.

Invisible en developpement : les navigateurs considerent `http://localhost`
comme une origine sure et y acceptent les cookies `Secure`. Sur une adresse IP
en HTTP, ils ne le font pas. Le defaut n'apparait donc que sur le serveur.

Le drapeau est deduit d'APP_URL (src/lib/cookie-policy.ts) :

  APP_URL="https://..."   -> cookie Secure          protege
  APP_URL="http://..."    -> cookie non-Secure      fonctionne, mais EN CLAIR

Contrairement a allowedOrigins, cette valeur est lue A L'EXECUTION : un
`pm2 reload` suffit apres l'avoir changee, sans recompiler.

CE QUE CELA COUTE, ET IL FAUT LE SAVOIR

Sans TLS, le cookie de session circule EN CLAIR a chaque requete. Quiconque
observe le reseau entre le navigateur et le serveur peut le copier et se faire
passer pour l'utilisateur, sans avoir besoin du mot de passe. Le correctif
ci-dessus rend l'application UTILISABLE en HTTP ; il ne la rend pas SURE.

Mettre l'application derriere HTTPS est la seule vraie reponse. Avec un nom de
domaine, certbot suffit :

  sudo apt install certbot python3-certbot-nginx
  sudo certbot --nginx -d support.example.com

Puis passer APP_URL en https:// et recharger. Le cookie redevient Secure tout
seul.


--------------------------------------------------------------------------------
DERRIERE UN PROXY INVERSE : APP_URL DOIT PORTER LE PORT
--------------------------------------------------------------------------------

Symptome, apres connexion :

  This page couldn't load. A server error occurred.
  ERROR 718958208@E80

Dans `pm2 logs` :

  `x-forwarded-host` header with value `158.158.16.228` does not match
  `origin` header with value `158.158.16.228:81`
  Invalid Server Actions request.

Next compare l'en-tete Origin du navigateur au X-Forwarded-Host transmis par
le proxy, et refuse l'action si les deux different — c'est sa protection CSRF.
Un proxy qui ecoute sur un port non standard et le retire de X-Forwarded-Host
provoque cet ecart sans qu'aucune attaque soit en cause. TOUTES les Server
Actions tombent alors, connexion comprise.

CORRECTION COTE APPLICATION (deja en place)

next.config.ts derive `serverActions.allowedOrigins` d'APP_URL. Cette variable
doit donc contenir l'URL PUBLIQUE COMPLETE, port inclus :

  APP_URL="http://158.158.16.228:81"      correct
  APP_URL="http://158.158.16.228"         le port manque, l'erreur persiste
  APP_URL="http://localhost:3000"         valeur de developpement, ne corrige rien

Plusieurs origines (nom de domaine ET adresse IP) :

  SERVER_ACTIONS_ORIGINS="support.bpay.com,10.0.0.5:81"

APP_URL est lue A LA COMPILATION : apres l'avoir changee, il faut relancer
`npm run build` puis `pm2 reload`. Le deploiement le fait deja.

CORRECTION COTE PROXY (plus propre, cumulable)

  nginx :  proxy_set_header X-Forwarded-Host $http_host;

`$http_host` conserve le port ; `$host` le supprime, ce qui cause le probleme.


--------------------------------------------------------------------------------
DÉPENDANCES : NE RÉGÉNÉREZ PAS LE VERROU SOUS WINDOWS
--------------------------------------------------------------------------------

npm sous Windows ÉLAGUE les sous-arbres `wasm32` du verrou. Les paquets
concernés — @img/sharp-wasm32, @tailwindcss/oxide-wasm32-wasi,
@unrs/resolver-binding-wasm32-wasi — réclament `@emnapi/*`, et leurs entrées
n'apparaissent jamais dans un verrou produit sous Windows.

Conséquence : `npm install` sous Windows produit un verrou qui semble correct
en local (`npm ci` y passe) mais que la CI Linux REFUSE, avec :

  npm error Missing: @emnapi/runtime@1.11.3 from lock file

Ce n'est pas un bogue de la CI : `npm ci` refuse tout écart entre package.json
et le verrou, y compris sur des dépendances facultatives. C'est ce refus qui
rend l'installation reproductible.

Après tout ajout ou retrait de dépendance, régénérez le verrou dans l'image de
la CI, pas sur votre poste :

  docker run --rm -v "$PWD:/w" -w /w node:24-slim \
    npm install --package-lock-only

Sous Git Bash, préfixez par MSYS_NO_PATHCONV=1 — sinon `/w` devient `W:/`.

N'importe quelle image Linux convient : ce qui manque au verrou produit sous
Windows, ce sont les sous-arbres `wasm32`, pas une libc particulière. Le
verrou énumère de toute façon toutes les plateformes — vérifié, il contient
19 variantes glibc et 11 musl — donc il reste valide sous Windows comme sur le
serveur. L'inverse n'est pas vrai.

Pour vérifier avant de pousser, exactement comme le fait la CI :

  docker run --rm -v "$PWD:/w" -w /w node:24-slim npm ci --dry-run


--------------------------------------------------------------------------------
PIPELINE GITLAB
--------------------------------------------------------------------------------

  verifier     typage + lint                automatique, hors ligne
  construire   compilation Next             automatique, hors ligne
  deployer     ssh + build + migrate + pm2  branche par defaut

Le PDF de formation n'est plus regenere par le pipeline. Il se produit a la
demande avec `npm run guide:pdf`, et le fichier committe dans public/ reste la
version distribuable.

L'IMAGE SUIT LE SERVEUR

  node:20-slim — Debian et Node 20, la configuration exacte du serveur.

Ni Alpine (musl la ou le serveur utilise glibc : sharp, @tailwindcss/oxide,
lightningcss et unrs-resolver livrent un binaire par libc), ni une version
majeure superieure : valider sur Node 24 ce qui s'execute sur Node 20 revient
a ne rien valider. Si vous montez le serveur de version, changez l'image dans
le meme commit.

DEUX PIEGES QUI ONT FAIT ECHOUER LE PIPELINE

DATABASE_URL est obligatoire dans TOUS les jobs, pas seulement celui qui
compile. `prisma generate` est dans le before_script partage et charge
prisma.config.ts, dont `env('DATABASE_URL')` LEVE quand la variable manque.
Sans elle, chaque job meurt avant sa premiere commande — le job « lint »
echouait ainsi sans avoir jamais execute eslint. La valeur du pipeline est un
leurre : `generate` lit le schema et ecrit le client, il ne se connecte jamais.
Aucun job ne parle a la base ; les migrations tournent sur le serveur.

`npm run typecheck` lance `next typegen` avant `tsc`. Les types PageProps et
LayoutProps sont GENERES par Next dans .next/types : sur une copie fraiche ils
n'existent pas, et `tsc` echoue sur six fichiers. En local, `next dev` les avait
deja produits — d'ou un typage vert sur le poste et rouge en CI.

VARIABLES A CREER (Settings -> CI/CD -> Variables)

  SSH_PRIVATE_KEY   type FILE, protegee. Cle dediee au deploiement, sans
                    phrase de passe, sa publique dans authorized_keys.
  SSH_KNOWN_HOSTS   sortie de `ssh-keyscan -H <ip>` lancee DEPUIS UNE MACHINE
                    DE CONFIANCE, jamais depuis le runner : scanner depuis le
                    runner revient a faire confiance a ce qui repond.
  SERVER_USER       compte de deploiement
  SERVER_IP         adresse du serveur
  APP_PATH          dossier du depot sur le serveur
  PM2_APP_NAME      nom du processus pm2

CE QUE FAIT LE DEPLOIEMENT

  git reset --hard $CI_COMMIT_SHA   le commit VERIFIE, pas l'etat de master
  npm ci                            depuis le verrou
  npx prisma generate
  npm run build                     AVANT la migration
  npx prisma migrate deploy         apres, pour qu'une compilation ratee ne
                                    laisse pas la base en avance sur le code
  pm2 reload --update-env
  pm2 save

Les migrations tournent SUR LE SERVEUR, pas dans le runner : c'est la que se
trouve l'acces a la base. Aucun etage du pipeline ne se connecte a la base.

`npm run check` N'EST PAS dans le pipeline et ne doit pas y entrer : la suite
lit la base metier de production, ecrit des alertes, cree puis supprime des
comptes de test, et check:webhook PUBLIE reellement dans Slack.

ATTENTION AU FICHIER EGARE

Le .gitlab-ci.yml qui compte est celui du DEPOT (bpay-support/.gitlab-ci.yml).
Un fichier du meme nom place dans le dossier parent n'est jamais lu par GitLab.



--------------------------------------------------------------------------------
SLACK
--------------------------------------------------------------------------------

  npm run slack:configure -- "https://hooks.slack.com/services/..." gEVQAmrSdx52dBocigVa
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

  npm run db:migrate      créer une migration après un changement de schéma
  npm run db:deploy       appliquer les migrations (prod, CI)
  npm run db:migrate:status  ce qui est appliqué et ce qui reste
  npm run db:status       tables et volumétrie
  npm run db:connections  état des connexions PostgreSQL

CHANGER LE SCHÉMA : LA SEULE PROCÉDURE

  1. modifier prisma/schema.prisma
  2. npm run db:migrate -- --name ce_que_ca_fait
  3. RELIRE le SQL généré dans prisma/migrations/<horodatage>_ce_que_ca_fait/
  4. committer le schéma ET la migration ensemble
  5. en production : npm run db:deploy (ou l'étage « migrer » du pipeline)

`migrate deploy` n'invente rien : il applique, dans l'ordre, les fichiers SQL
déjà relus en revue. Il ne compare pas le schéma à la base et ne proposera
jamais de supprimer une colonne de lui-même.

  npm run db:push         PROTOTYPAGE LOCAL UNIQUEMENT

`db push` fait l'inverse : il compare le schéma à la base et la réaligne, sans
laisser de trace. Un champ retiré du schéma par erreur devient une colonne
supprimée — et il n'y a aucun fichier à relire pour s'en apercevoir. Il n'est
DANS AUCUN pipeline, et ne doit jamais y entrer.

La base a été baselinée le 3 septembre 2026 : `prisma/migrations/0_init`
décrit l'état existant et a été marqué comme déjà appliqué, sans être exécuté.
C'est ce qui permet à `migrate deploy` de fonctionner sur une base qui
préexistait à l'historique de migrations.

Deux bases, à ne pas confondre :

  Supabase (PostgreSQL)   propriété de cette application, gérée par Prisma.
  bpay_bd                 base métier, accédée en LECTURE SEULE pour la
                          détection proactive. Aucun schéma Prisma ne la
                          décrit : elle ne peut pas être migrée depuis ici,
                          et la session MySQL est ouverte en lecture seule.

Après tout changement de schéma, REDÉMARREZ le serveur de développement : il
garde en mémoire le client Prisma chargé au démarrage, et les pages touchant
aux nouvelles tables renverraient une erreur 500 trompeuse.


--------------------------------------------------------------------------------
DÉPENDANCES : NE RÉGÉNÉREZ PAS LE VERROU SOUS WINDOWS
--------------------------------------------------------------------------------

npm sous Windows ÉLAGUE les sous-arbres `wasm32` du verrou. Les paquets
concernés — @img/sharp-wasm32, @tailwindcss/oxide-wasm32-wasi,
@unrs/resolver-binding-wasm32-wasi — réclament `@emnapi/*`, et leurs entrées
n'apparaissent jamais dans un verrou produit sous Windows.

Conséquence : `npm install` sous Windows produit un verrou qui semble correct
en local (`npm ci` y passe) mais que la CI Linux REFUSE, avec :

  npm error Missing: @emnapi/runtime@1.11.3 from lock file

Ce n'est pas un bogue de la CI : `npm ci` refuse tout écart entre package.json
et le verrou, y compris sur des dépendances facultatives. C'est ce refus qui
rend l'installation reproductible.

Après tout ajout ou retrait de dépendance, régénérez le verrou dans l'image de
la CI, pas sur votre poste :

  docker run --rm -v "$PWD:/w" -w /w node:24-slim \
    npm install --package-lock-only

Sous Git Bash, préfixez par MSYS_NO_PATHCONV=1 — sinon `/w` devient `W:/`.

N'importe quelle image Linux convient : ce qui manque au verrou produit sous
Windows, ce sont les sous-arbres `wasm32`, pas une libc particulière. Le
verrou énumère de toute façon toutes les plateformes — vérifié, il contient
19 variantes glibc et 11 musl — donc il reste valide sous Windows comme sur le
serveur. L'inverse n'est pas vrai.

Pour vérifier avant de pousser, exactement comme le fait la CI :

  docker run --rm -v "$PWD:/w" -w /w node:24-slim npm ci --dry-run


--------------------------------------------------------------------------------
PIPELINE GITLAB
--------------------------------------------------------------------------------

  verifier     typage + lint            automatique, hors ligne
  guide-pdf    régénère le PDF          si src/lib/guide a bougé
  construire   compilation Next         automatique, hors ligne
  migrer       prisma migrate deploy    MANUEL, branche par défaut seulement

Variable à définir dans Settings → CI/CD → Variables, en « masked » et
« protected » :

  DATABASE_URL   utilisée par le seul étage « migrer »

`npm run check` N'EST PAS dans le pipeline, et ne doit pas y entrer : cette
suite n'est pas inerte. Elle lit la base métier de production, écrit des
alertes, crée puis supprime des comptes de test, et `check:webhook` PUBLIE
réellement dans Slack pour valider une URL. Elle se lance à la main.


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

  DATABASE_URL         PostgreSQL Supabase (pooler, port 6543)
  DIRECT_URL           PostgreSQL Supabase pour les migrations (port 5432)
  ANTHROPIC_API_KEY    analyse IA
  ENCRYPTION_KEY       chiffrement des jetons Slack (AES-256-GCM)
  SESSION_SECRET       cookies de session
  CRON_SECRET          route de balayage automatique
  APP_URL              liens dans les messages Slack

La connexion à la base métier bpay_bd n'est pas dans .env : un super
administrateur la saisit dans Réglages → Base métier BPay (chiffrée en base).

NE METTEZ AUCUN MOT DE PASSE dans README.md ni dans ce fichier : ils sont suivis
par git et partent sur GitLab. Un mot de passe committé reste dans l'historique
même après suppression — la seule vraie correction est de le renouveler.
