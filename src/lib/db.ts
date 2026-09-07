import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { PrismaClient } from '@prisma/client'

/**
 * DATABASE_URL est écrite au format Prisma (pour Migrate, cf. prisma.config.ts).
 * Le driver mariadb attend un objet de configuration, d'où cette conversion —
 * en particulier `sslaccept=strict` côté Prisma devient `ssl` côté driver.
 */
function adapterConfig() {
  const raw = process.env.DATABASE_URL
  if (!raw) {
    throw new Error('DATABASE_URL manquante — copiez .env.example vers .env')
  }

  const url = new URL(raw)
  const sslMode = url.searchParams.get('sslaccept')
  const isLocal = url.hostname === '127.0.0.1' || url.hostname === 'localhost'

  return {
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    // Azure Database for MySQL impose TLS, contrairement à notre MySQL local.
    ssl: isLocal
      ? false
      : sslMode === 'accept_invalid_certs'
        ? { rejectUnauthorized: false }
        : { rejectUnauthorized: true },

    // La base est distante et chaque connexion passe une poignée de main TLS :
    // les valeurs par défaut du driver, pensées pour un serveur local, font
    // expirer l'acquisition dès que quelques requêtes partent en parallèle.
    connectionLimit: 10,
    acquireTimeout: 30_000,
    connectTimeout: 20_000,
    initializationTimeout: 30_000,
    // La base est partagée avec d'autres applications BPay, qui y laissent
    // déjà des centaines de connexions dormantes : on rend les nôtres vite.
    idleTimeout: 60,
  }
}

// Le rechargement à chaud de `next dev` réévalue ce module à chaque édition ;
// sans ce cache global on ouvrirait un pool de connexions par rechargement.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function createClient() {
  return new PrismaClient({
    adapter: new PrismaMariaDb(adapterConfig()),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })
}

export const db = globalForPrisma.prisma ?? createClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db
}
