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

/**
 * Chacun corrige son propre nom d'affichage.
 *
 * Devenu nécessaire avec l'invitation par simple adresse : le nom y est DÉDUIT
 * de la partie locale — « jean.dupont@bpay.com » donne « Jean Dupont » — et
 * cette supposition se trompe dès que l'adresse ne suit pas ce format.
 * « jdupont », « contact », « j.d.2 » ne sont pas des noms.
 *
 * Sans cet écran, une déduction ratée restait affichée pour toujours : ni
 * l'intéressé ni un administrateur ne pouvait la corriger.
 *
 * Le nom n'est qu'un affichage. L'identité de connexion reste l'adresse, et le
 * changer n'ouvre donc aucun accès — c'est pourquoi il ne demande pas le mot de
 * passe, contrairement au changement de mot de passe lui-même.
 */
const nameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Le nom doit faire au moins deux caractères')
    .max(80, 'Le nom ne peut pas dépasser 80 caractères'),
})

export async function updateName(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const user = await requireUser()

  const parsed = nameSchema.safeParse({ name: formData.get('name') })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Nom invalide' }
  }

  if (parsed.data.name === user.name) {
    return { success: 'Aucun changement : le nom est déjà celui-là.' }
  }

  await db.user.update({
    where: { id: user.id },
    data: { name: parsed.data.name },
  })

  // Le nom paraît dans la barre latérale, sur les relances, dans l'historique
  // des contacts et sur les fiches clients. Revalider la seule page du profil
  // laisserait l'ancien nom partout ailleurs jusqu'au prochain chargement.
  revalidatePath('/', 'layout')

  return { success: 'Nom mis à jour.' }
}
