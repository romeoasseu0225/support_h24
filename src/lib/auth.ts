import 'server-only'

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import bcrypt from 'bcryptjs'
import type { Role, User } from '@prisma/client'
import { db } from './db'
import { roleAtLeast } from './constants'
import { secureCookies } from './cookie-policy'

const COOKIE_NAME = 'supporth24_session'
const SESSION_DAYS = 30

export type SessionUser = Pick<
  User,
  'id' | 'email' | 'name' | 'role' | 'avatarColor'
>

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

/**
 * Seul le SHA-256 du jeton est stocké : une fuite de la table `Session` ne
 * permet pas de rejouer les sessions. Le jeton clair ne vit que dans le cookie.
 */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function createSession(
  userId: string,
  userAgent?: string,
): Promise<void> {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)

  await db.session.create({
    data: { userId, tokenHash: hashToken(token), userAgent, expiresAt },
  })

  const store = await cookies()
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Déduit d'APP_URL, et non de NODE_ENV : un cookie `Secure` posé sur du
    // HTTP simple est rejeté par le navigateur, ce qui renvoyait vers l'écran
    // de connexion à chaque clic. Voir cookie-policy.ts.
    secure: secureCookies(process.env.APP_URL, process.env.NODE_ENV),
    path: '/',
    expires: expiresAt,
  })
}

export async function destroySession(): Promise<void> {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value

  if (token) {
    await db.session
      .deleteMany({ where: { tokenHash: hashToken(token) } })
      .catch(() => {})
  }

  store.delete(COOKIE_NAME)
}

/** Retourne l'utilisateur connecté, ou null. Ne redirige pas. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return null

  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          avatarColor: true,
          isActive: true,
        },
      },
    },
  })

  if (!session || session.expiresAt < new Date() || !session.user.isActive) {
    return null
  }

  const { isActive: _isActive, ...user } = session.user
  return user
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return user
}

export function hasAtLeast(user: SessionUser, role: Role): boolean {
  return roleAtLeast(user.role, role)
}

export async function requireRole(role: Role): Promise<SessionUser> {
  const user = await requireUser()
  if (!hasAtLeast(user, role)) redirect('/')
  return user
}

/**
 * Comparaison à temps constant pour les jetons de portail client, qui voyagent
 * dans l'URL et sont donc devinables message par message sans cette précaution.
 */
export function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export async function purgeExpiredSessions(): Promise<number> {
  const { count } = await db.session.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  })
  return count
}
