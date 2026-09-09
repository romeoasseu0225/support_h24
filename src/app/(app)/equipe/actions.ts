'use server'

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { sendInvitation } from '@/lib/invitation'

export type TeamState = {
  error?: string
  success?: string
  /** Affiché une seule fois : il n'est jamais relisible ensuite. */
  generatedPassword?: string
  generatedFor?: string
  /**
   * Sort du courriel d'accès. `undefined` quand aucun envoi n'était attendu.
   *
   * L'échec ne doit PAS annuler la création : le compte existe, le mot de passe
   * est valide, et seul l'acheminement a manqué. L'interface affiche alors le
   * mot de passe pour transmission manuelle, plutôt que de laisser croire à un
   * échec complet.
   */
  emailSent?: boolean
  emailError?: string
}

/** ~120 bits d'entropie. Le mot de passe n'est stocké que haché. */
function generatePassword(): string {
  return randomBytes(15).toString('base64url')
}

/** Palette lisible sur fond clair, assignée en rotation aux nouveaux membres. */
const AVATAR_COLORS = [
  '#2e6f52',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#db2777',
  '#0284c7',
]

// ------------------------------------------------------------- Utilisateurs

const createUserSchema = z.object({
  email: z.email('Adresse e-mail invalide'),
  name: z.string().trim().min(2, 'Nom trop court'),
  role: z.enum(['ADMIN', 'SUPPORT', 'VIEWER']),
})

export async function createUser(
  _prev: TeamState,
  formData: FormData,
): Promise<TeamState> {
  await requireRole('ADMIN')

  const parsed = createUserSchema.safeParse({
    email: String(formData.get('email') ?? '').trim().toLowerCase(),
    name: formData.get('name'),
    role: formData.get('role'),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  const existing = await db.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true },
  })
  if (existing) {
    return { error: 'Un compte existe déjà avec cette adresse.' }
  }

  const password = generatePassword()
  const count = await db.user.count()

  await db.user.create({
    data: {
      ...parsed.data,
      passwordHash: await bcrypt.hash(password, 12),
      avatarColor: AVATAR_COLORS[count % AVATAR_COLORS.length]!,
    },
  })

  const courriel = await sendInvitation({
    email: parsed.data.email,
    name: parsed.data.name,
    password,
  })

  revalidatePath('/equipe')
  return {
    success: courriel.sent
      ? `Compte créé pour ${parsed.data.name}. Ses accès lui ont été envoyés par courriel.`
      : `Compte créé pour ${parsed.data.name}.`,
    generatedPassword: password,
    generatedFor: parsed.data.email,
    emailSent: courriel.sent,
    emailError: courriel.error,
  }
}

export async function updateUserRole(
  userId: string,
  role: string,
): Promise<TeamState> {
  const admin = await requireRole('ADMIN')

  const valid = ['SUPER_ADMIN', 'ADMIN', 'SUPPORT', 'VIEWER'] as const
  if (!valid.includes(role as (typeof valid)[number])) {
    return { error: 'Rôle inconnu.' }
  }

  // Un administrateur ordinaire ne peut ni se hisser au rang supérieur, ni
  // en dégrader quelqu'un : le super administrateur ne se prend pas, il se donne.
  const target = await db.user.findUnique({
    where: { id: userId },
    select: { role: true },
  })
  if (!target) return { error: 'Utilisateur introuvable.' }

  if (
    admin.role !== 'SUPER_ADMIN' &&
    (role === 'SUPER_ADMIN' || target.role === 'SUPER_ADMIN')
  ) {
    return {
      error: 'Seul un super administrateur peut attribuer ou retirer ce rôle.',
    }
  }

  if (userId === admin.id && role !== admin.role) {
    return {
      error: 'Vous ne pouvez pas modifier votre propre rôle.',
    }
  }

  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN' && (await isLastActiveAdmin(userId))) {
    return {
      error: "C'est le dernier administrateur actif — l'espace deviendrait ingérable.",
    }
  }

  await db.user.update({
    where: { id: userId },
    data: { role: role as (typeof valid)[number] },
  })

  revalidatePath('/equipe')
  return { success: 'Rôle mis à jour.' }
}

export async function toggleUserActive(userId: string): Promise<TeamState> {
  const admin = await requireRole('ADMIN')

  if (userId === admin.id) {
    return { error: 'Vous ne pouvez pas désactiver votre propre compte.' }
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { isActive: true },
  })
  if (!user) return { error: 'Utilisateur introuvable.' }

  if (user.isActive && (await isLastActiveAdmin(userId))) {
    return { error: "C'est le dernier administrateur actif." }
  }

  await db.user.update({
    where: { id: userId },
    data: { isActive: !user.isActive },
  })

  // Désactiver un compte doit couper les sessions en cours, sinon l'accès
  // survit à la décision.
  if (user.isActive) {
    await db.session.deleteMany({ where: { userId } })
  }

  revalidatePath('/equipe')
  return {
    success: user.isActive
      ? 'Compte désactivé et sessions fermées.'
      : 'Compte réactivé.',
  }
}

export async function resetUserPassword(userId: string): Promise<TeamState> {
  await requireRole('ADMIN')

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  })
  if (!user) return { error: 'Utilisateur introuvable.' }

  const password = generatePassword()
  await db.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(password, 12) },
  })
  await db.session.deleteMany({ where: { userId } })

  const courriel = await sendInvitation({
    email: user.email,
    name: user.name,
    password,
    reset: true,
  })

  revalidatePath('/equipe')
  return {
    success: courriel.sent
      ? `Mot de passe réinitialisé pour ${user.name}, et envoyé à son adresse. Ses sessions ont été fermées.`
      : `Mot de passe réinitialisé pour ${user.name}. Ses sessions ont été fermées.`,
    generatedPassword: password,
    generatedFor: user.email,
    emailSent: courriel.sent,
    emailError: courriel.error,
  }
}

/**
 * L'identifiant Slack permet de mentionner nommément un administrateur quand
 * une anomalie apparaît. Il se copie depuis Slack : profil → « Copier
 * l'identifiant du membre ».
 */
export async function setSlackUserId(
  userId: string,
  slackUserId: string,
): Promise<TeamState> {
  await requireRole('ADMIN')

  const value = slackUserId.trim().toUpperCase()

  if (value && !/^[UW][A-Z0-9]{6,}$/.test(value)) {
    return {
      error:
        "Identifiant Slack invalide — il commence par U et se copie depuis le profil du membre.",
    }
  }

  await db.user.update({
    where: { id: userId },
    data: { slackUserId: value || null },
  })

  revalidatePath('/equipe')
  return {
    success: value
      ? 'Identifiant Slack enregistré.'
      : 'Identifiant Slack retiré.',
  }
}

/** Compte les deux rangs : un super administrateur reste un administrateur. */
async function isLastActiveAdmin(userId: string): Promise<boolean> {
  const others = await db.user.count({
    where: {
      role: { in: ['ADMIN', 'SUPER_ADMIN'] },
      isActive: true,
      NOT: { id: userId },
    },
  })
  return others === 0
}

// ------------------------------------------------------------------ Groupes

const groupSchema = z.object({
  name: z.string().trim().min(2, 'Nom de groupe trop court'),
  description: z
    .string()
    .trim()
    .transform((v) => (v === '' ? undefined : v))
    .optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Couleur invalide'),
})

export async function createGroup(
  _prev: TeamState,
  formData: FormData,
): Promise<TeamState> {
  await requireRole('ADMIN')

  const parsed = groupSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  const existing = await db.userGroup.findUnique({
    where: { name: parsed.data.name },
    select: { id: true },
  })
  if (existing) return { error: 'Un groupe porte déjà ce nom.' }

  await db.userGroup.create({ data: parsed.data })

  revalidatePath('/equipe')
  return { success: `Groupe « ${parsed.data.name} » créé.` }
}

export async function deleteGroup(groupId: string): Promise<TeamState> {
  await requireRole('ADMIN')

  const clients = await db.client.count({ where: { groupId } })
  if (clients > 0) {
    return {
      error: `${clients} dossier(s) sont rattachés à ce groupe. Réassignez-les avant de le supprimer.`,
    }
  }

  await db.userGroup.delete({ where: { id: groupId } })

  revalidatePath('/equipe')
  return { success: 'Groupe supprimé.' }
}

export async function addGroupMember(
  groupId: string,
  userId: string,
): Promise<TeamState> {
  await requireRole('ADMIN')

  await db.userGroupMember.upsert({
    where: { groupId_userId: { groupId, userId } },
    update: {},
    create: { groupId, userId },
  })

  revalidatePath('/equipe')
  return { success: 'Membre ajouté au groupe.' }
}

export async function removeGroupMember(
  groupId: string,
  userId: string,
): Promise<TeamState> {
  await requireRole('ADMIN')

  await db.userGroupMember.delete({
    where: { groupId_userId: { groupId, userId } },
  })

  revalidatePath('/equipe')
  return { success: 'Membre retiré du groupe.' }
}

/** Un seul référent par groupe : c'est lui qui reçoit les escalades. */
export async function setGroupLead(
  groupId: string,
  userId: string,
): Promise<TeamState> {
  await requireRole('ADMIN')

  const current = await db.userGroupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
    select: { isLead: true },
  })
  if (!current) return { error: 'Ce membre ne fait pas partie du groupe.' }

  await db.$transaction([
    db.userGroupMember.updateMany({
      where: { groupId },
      data: { isLead: false },
    }),
    ...(current.isLead
      ? []
      : [
          db.userGroupMember.update({
            where: { groupId_userId: { groupId, userId } },
            data: { isLead: true },
          }),
        ]),
  ])

  revalidatePath('/equipe')
  return {
    success: current.isLead ? 'Référent retiré.' : 'Référent désigné.',
  }
}

/**
 * Ce qu'une suppression laisserait derrière elle.
 *
 * Le schéma place toutes les relations d'historique en `SetNull` : les échanges
 * consignés, les journaux et les imports SURVIVENT à la suppression du compte.
 * Ce n'est pas l'historique qui se perd, c'est son ATTRIBUTION — et surtout les
 * rattachements vivants : un client sans responsable et une relance sans
 * assigné ne réapparaissent dans aucune liste de personne.
 *
 * C'est exactement ainsi qu'un portefeuille devient orphelin sans que rien ne
 * le signale. Ces chiffres sont donc montrés AVANT, pas après.
 */
export type UserFootprint = {
  clients: number
  tasks: number
  blockers: number
  contacts: number
  groups: number
}

export async function userFootprint(userId: string): Promise<UserFootprint> {
  await requireRole('ADMIN')

  const [clients, tasks, blockers, contacts, groups] = await Promise.all([
    db.client.count({ where: { ownerId: userId, archivedAt: null } }),
    db.followUpTask.count({
      where: { assigneeId: userId, status: { in: ['OPEN', 'ESCALATED'] } },
    }),
    db.blocker.count({ where: { assigneeId: userId, resolvedAt: null } }),
    db.contact.count({ where: { userId } }),
    db.userGroupMember.count({ where: { userId } }),
  ])

  return { clients, tasks, blockers, contacts, groups }
}

/**
 * Supprime définitivement un compte, à condition qu'il soit déjà désactivé.
 *
 * La désactivation préalable n'est pas une formalité : elle a déjà fermé les
 * sessions et retiré la personne des écrans, ce qui laisse le temps de
 * constater ce qui se détache. Autoriser la suppression directe reviendrait à
 * confondre « cette personne est partie » et « je veux effacer sa trace ».
 *
 * La désactivation reste d'ailleurs le geste normal. Supprimer n'a de sens que
 * pour un compte créé par erreur, une adresse mal saisie lors d'une invitation,
 * ou une obligation d'effacement.
 */
export async function deleteUser(userId: string): Promise<TeamState> {
  const admin = await requireRole('ADMIN')

  if (userId === admin.id) {
    return { error: 'Vous ne pouvez pas supprimer votre propre compte.' }
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { isActive: true, name: true, role: true },
  })
  if (!user) return { error: 'Utilisateur introuvable.' }

  if (user.isActive) {
    return {
      error:
        'Désactivez d’abord ce compte : la suppression est irréversible et ne doit pas se faire d’un seul geste.',
    }
  }

  // Un super administrateur ne se supprime pas depuis cet écran : le rang
  // gouverne les fonctions IA, et le perdre par inadvertance laisserait
  // l'espace sans personne pour les rétablir.
  if (user.role === 'SUPER_ADMIN') {
    return {
      error:
        'Un compte super administrateur ne se supprime pas ici. Rétrogradez-le d’abord.',
    }
  }

  // `SetNull` sur les relations d'historique, `Cascade` sur les sessions, les
  // abonnements push et les appartenances aux groupes : la base se charge du
  // détachement, décrit dans le schéma plutôt que réécrit ici.
  await db.user.delete({ where: { id: userId } })

  revalidatePath('/equipe')
  return {
    success: `Compte de ${user.name} supprimé. L’historique reste, sans son nom.`,
  }
}
