'use server'

import { createHash } from 'node:crypto'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/lib/db'
import { hashPassword, requireUser, verifyPassword } from '@/lib/auth'

export type ProfileState = { error?: string; success?: string }

const schema = z
  .object({
    current: z.string().min(1, 'Saisissez votre mot de passe actuel'),
    next: z
      .string()
      .min(12, 'Le nouveau mot de passe doit faire au moins 12 caractères'),
    confirm: z.string().min(1, 'Confirmez le nouveau mot de passe'),
  })
  .refine((data) => data.next === data.confirm, {
    message: 'Les deux saisies ne correspondent pas',
    path: ['confirm'],
  })
  .refine((data) => data.next !== data.current, {
    message: 'Le nouveau mot de passe doit différer de l’actuel',
    path: ['next'],
  })

/**
 * Chacun peut changer son propre mot de passe : jusqu'ici il fallait passer
 * par un administrateur, ce qui obligeait à faire transiter un mot de passe
 * d'une personne à une autre.
 */
export async function changePassword(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const user = await requireUser()

  const parsed = schema.safeParse({
    current: String(formData.get('current') ?? ''),
    next: String(formData.get('next') ?? ''),
    confirm: String(formData.get('confirm') ?? ''),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  const account = await db.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  })
  if (!account) return { error: 'Compte introuvable.' }

  if (!(await verifyPassword(parsed.data.current, account.passwordHash))) {
    return { error: 'Mot de passe actuel incorrect.' }
  }

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.next) },
  })

  // Changer de mot de passe doit chasser les sessions ouvertes ailleurs —
  // c'est souvent la raison même du changement. La session courante survit,
  // sinon l'utilisateur serait déconnecté par son propre geste.
  const store = await cookies()
  const token = store.get('supporth24_session')?.value
  const currentHash = token
    ? createHash('sha256').update(token).digest('hex')
    : null

  const { count } = await db.session.deleteMany({
    where: {
      userId: user.id,
      ...(currentHash ? { NOT: { tokenHash: currentHash } } : {}),
    },
  })

  revalidatePath('/profil')
  return {
    success:
      count > 0
        ? `Mot de passe modifié. ${count} autre(s) session(s) ont été fermées.`
        : 'Mot de passe modifié.',
  }
}
