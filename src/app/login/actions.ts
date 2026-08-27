'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { db } from '@/lib/db'
import { createSession, verifyPassword } from '@/lib/auth'

const schema = z.object({
  email: z.email("Adresse e-mail invalide"),
  password: z.string().min(1, 'Mot de passe requis'),
})

export type LoginState = { error?: string }

export async function login(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = schema.safeParse({
    email: String(formData.get('email') ?? '').trim().toLowerCase(),
    password: String(formData.get('password') ?? ''),
  })

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  const user = await db.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, passwordHash: true, isActive: true },
  })

  // Message identique dans tous les cas d'échec : ne pas révéler quels
  // e-mails existent en base.
  const genericError = { error: 'E-mail ou mot de passe incorrect' }

  if (!user || !user.isActive) {
    // Coût de hachage payé quand même, pour ne pas distinguer les deux cas au chrono.
    await verifyPassword(parsed.data.password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv')
    return genericError
  }

  if (!(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return genericError
  }

  const userAgent = (await headers()).get('user-agent') ?? undefined
  await createSession(user.id, userAgent)

  redirect('/')
}
