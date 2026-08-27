// Prisma 7 ne charge plus .env tout seul : il faut le faire explicitement ici.
import 'dotenv/config'
import { defineConfig, env } from 'prisma/config'

// Depuis Prisma 7, l'URL de connexion ne vit plus dans schema.prisma : elle est
// fournie ici pour Migrate, et via un driver adapter pour le client (src/lib/db.ts).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
})
