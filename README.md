# SupportH24

Suivi des intégrations clients et partenaires BPay : avancement, blocages,
satisfaction, relances et détection proactive d'anomalies de transactions.

## Démarrer

```bash
npm install
cp .env.example .env   # puis renseigner les valeurs
npm run db:deploy      # créer les tables (migrations)
npm run seed           # jalons, délais de relance, compte admin
npm run dev
```

L'application écoute sur http://localhost:3000.

## Commandes utiles

| Commande | Rôle |
|---|---|
| `npm run check` | Toute la suite de vérifications |
| `npm run check:ai` | Valide la clé Anthropic (appel payant, ~0,03 $) |
| `npm run admin -- <email> "<nom>"` | Crée un admin ou réinitialise son mot de passe |
| `npm run scan` | Balayage manuel des anomalies du jour |
| `npm run slack:configure -- <url>` | Branche un canal Slack |
| `npm run db:status` | Tables et volumétrie |
| `npm run db:connections` | État des connexions PostgreSQL |

## Secrets

Tout vit dans `.env`, jamais versionné. **Ne mettez aucun mot de passe dans
ce fichier README** : il est suivi par git et parti sur GitLab.

## Bases de données

- Supabase (PostgreSQL) — propriété de cette application, gérée par Prisma.
- `bpay_bd` — base métier, accédée **en lecture seule** pour la détection
  proactive. Aucun schéma Prisma ne la décrit : elle ne peut pas être migrée
  depuis ce projet.
