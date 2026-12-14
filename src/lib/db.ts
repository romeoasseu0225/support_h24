import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

/**
 * La base vit chez Supabase (PostgreSQL). DATABASE_URL vise son pooler en mode
 * « transaction » (port 6543) : chaque requête emprunte une connexion serveur
 * le temps d'une transaction puis la rend, ce qui convient aux rafales de
 * requêtes courtes d'une application web. Migrate, lui, passe par DIRECT_URL
 * (cf. prisma.config.ts).
 */
function adapterConfig() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error('DATABASE_URL manquante — copiez .env.example vers .env')
  }

  return {
    connectionString,
    // Le pooler Supabase multiplexe déjà : un petit pool local suffit, et un
    // plus grand ne ferait que mettre des connexions en file côté serveur.
    max: 10,
    // La base est distante et chaque connexion passe une poignée de main TLS :
    // on laisse le temps de l'établir, et on rend vite celles qui dorment.
    connectionTimeoutMillis: 20_000,
    idleTimeoutMillis: 60_000,
  }
}

// Le rechargement à chaud de `next dev` réévalue ce module à chaque édition ;
// sans ce cache global on ouvrirait un pool de connexions par rechargement.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function createClient() {
  return new PrismaClient({
    adapter: new PrismaPg(adapterConfig()),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })
}

export const db = globalForPrisma.prisma ?? createClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db
}
