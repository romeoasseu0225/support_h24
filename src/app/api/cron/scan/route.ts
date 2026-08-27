import { timingSafeEqual } from 'node:crypto'
import { runProactiveScan } from '@/lib/proactive'

/**
 * Point d'entrée du balayage automatique. Appelé par un planificateur
 * (Task Scheduler, cron, ou un service externe) et non par un navigateur :
 * l'authentification passe donc par un secret partagé, pas par une session.
 */
export const dynamic = 'force-dynamic'

function authorized(request: Request): boolean {
  const expected = process.env.CRON_SECRET
  if (!expected) return false

  const header = request.headers.get('authorization') ?? ''
  const provided = header.startsWith('Bearer ') ? header.slice(7) : ''

  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  // Comparaison à temps constant : le secret voyage sur le réseau et se
  // devinerait sinon caractère par caractère.
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json(
      { error: 'Non autorisé' },
      { status: 401, headers: { 'cache-control': 'no-store' } },
    )
  }

  try {
    const result = await runProactiveScan()
    return Response.json(
      { ok: true, ...result, at: new Date().toISOString() },
      { headers: { 'cache-control': 'no-store' } },
    )
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Échec du balayage',
      },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    )
  }
}

/** GET renvoie seulement l'état, pour vérifier que la route est joignable. */
export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: 'Non autorisé' }, { status: 401 })
  }
  return Response.json({ ok: true, hint: 'Utilisez POST pour lancer un balayage.' })
}
