/**
 * Crée un administrateur, ou réinitialise le mot de passe s'il existe déjà.
 * Tant qu'il n'y a pas d'écran de changement de mot de passe, c'est le seul
 * moyen de reprendre la main sur un compte.
 *
 * Usage :
 *   npx tsx scripts/create-admin.ts <email> ["Nom complet"] [mot-de-passe]
 * Sans mot de passe, un mot de passe fort est généré et affiché une seule fois.
 */
import 'dotenv/config'

import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { db } from '../src/lib/db'

function generatePassword(): string {
  // 15 octets en base64url : ~120 bits d'entropie, sans caractère ambigu.
  return randomBytes(15).toString('base64url')
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--super')
  const superAdmin = process.argv.includes('--super')
  const [emailArg, nameArg, passwordArg] = args

  if (!emailArg) {
    console.error(
      'Usage : npx tsx scripts/create-admin.ts <email> ["Nom complet"] [mot-de-passe] [--super]',
    )
    process.exit(1)
  }

  const email = emailArg.trim().toLowerCase()
  const password = passwordArg ?? generatePassword()
  const passwordHash = await bcrypt.hash(password, 12)

  const existing = await db.user.findUnique({
    where: { email },
    select: { id: true, name: true },
  })

  const user = await db.user.upsert({
    where: { email },
    update: {
      passwordHash,
      role: superAdmin ? 'SUPER_ADMIN' : 'ADMIN',
      isActive: true,
    },
    create: {
      email,
      name: nameArg ?? email.split('@')[0]!,
      passwordHash,
      role: superAdmin ? 'SUPER_ADMIN' : 'ADMIN',
    },
    select: { email: true, name: true, role: true },
  })

  // Relire depuis la base et rejouer la vérification exacte que fait l'écran
  // de connexion : sans ça, on annoncerait un mot de passe sans preuve.
  const stored = await db.user.findUniqueOrThrow({
    where: { email },
    select: { passwordHash: true, isActive: true },
  })
  const valid = await bcrypt.compare(password, stored.passwordHash)
  if (!valid || !stored.isActive) {
    console.error(
      "Le mot de passe enregistré ne se vérifie pas — compte inutilisable, rien n'a été annoncé.",
    )
    process.exit(1)
  }

  // Réinitialiser un mot de passe doit invalider les sessions ouvertes,
  // sinon un accès déjà obtenu survivrait au changement.
  const { count } = await db.session.deleteMany({
    where: { user: { email } },
  })

  console.log('\n────────────────────────────────────────')
  console.log(existing ? '  Mot de passe réinitialisé' : '  Administrateur créé')
  console.log(`  Nom          : ${user.name}`)
  console.log(`  E-mail       : ${user.email}`)
  console.log(`  Mot de passe : ${password}`)
  console.log(`  Rôle         : ${user.role}`)
  if (count > 0) {
    console.log(`  ${count} session(s) ouverte(s) invalidée(s).`)
  }
  console.log('────────────────────────────────────────\n')
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error(error)
    await db.$disconnect()
    process.exit(1)
  })
