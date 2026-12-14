// Prisma 7 ne charge plus .env tout seul : il faut le faire explicitement ici.
import 'dotenv/config'
import { defineConfig } from 'prisma/config'

/*
  Supabase expose deux entrées vers la même base :
   - DATABASE_URL : le pooler en mode « transaction » (port 6543), pour
     l'application, qui ouvre et rend beaucoup de connexions courtes ;
   - DIRECT_URL : le pooler en mode « session » (port 5432), pour Migrate, qui
     a besoin d'une session stable (verrous consultatifs, DDL en transaction).
  Sans DIRECT_URL, Migrate se rabat sur DATABASE_URL — acceptable en local.
*/
const url = process.env.DIRECT_URL || process.env.DATABASE_URL
if (!url) {
  throw new Error('DATABASE_URL manquante — copiez .env.example vers .env')
}

// Depuis Prisma 7, l'URL de connexion ne vit plus dans schema.prisma : elle est
// fournie ici pour Migrate, et via un driver adapter pour le client (src/lib/db.ts).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url,
  },
})
