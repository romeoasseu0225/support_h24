/**
 * Vérifie l'interrupteur d'analyse IA : actif par défaut, coupé il bloque
 * réellement les appels au modèle, et seul un super administrateur le manie.
 * Usage : npx tsx scripts/check-ai-toggle.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'
import { roleAtLeast } from '../src/lib/constants'
import {
  AI_SETTING_KEY,
  aiUnavailableReason,
  aiUsable,
  getAiStatus,
  setAiEnabled,
} from '../src/lib/ai/settings'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  const initial = await db.appSetting.findUnique({
    where: { key: AI_SETTING_KEY },
  })

  try {
    // ------------------------------------------------ Actif par défaut
    await db.appSetting.deleteMany({ where: { key: AI_SETTING_KEY } })
    const fresh = await getAiStatus()
    check(
      'Sans réglage enregistré, l’analyse IA est active',
      fresh.enabled,
      'aucune décision explicite = activé',
    )
    check(
      'La clé est présente dans l’environnement',
      fresh.keyPresent,
    )
    check('Donc utilisable', fresh.usable === (fresh.keyPresent && fresh.enabled))
    check('Aucune trace de modification', fresh.updatedAt === null)

    // ------------------------------------------------------ Coupure
    await setAiEnabled(false, 'test@supporth24.local')
    const off = await getAiStatus()
    check('Après coupure, la fonction est désactivée', !off.enabled)
    check('Et devient inutilisable même avec une clé valide', !off.usable)
    check('L’auteur de la coupure est tracé', off.updatedBy === 'test@supporth24.local')
    check('La date de coupure est enregistrée', off.updatedAt !== null)

    const reason = await aiUnavailableReason()
    check(
      'Le motif renvoyé désigne la désactivation, pas la clé',
      reason !== null && reason.includes('super administrateur'),
      reason ?? 'aucun motif',
    )
    check('aiUsable() refuse', (await aiUsable()) === false)

    // ---------------------------------------------------- Réactivation
    await setAiEnabled(true, 'test@supporth24.local')
    const on = await getAiStatus()
    check('Réactivation rétablit la fonction', on.enabled && on.usable)
    check('Plus aucun motif de blocage', (await aiUnavailableReason()) === null)

    // ------------------------------------------------ Hiérarchie des rôles
    
    check(
      'Un super administrateur satisfait le niveau SUPER_ADMIN',
      roleAtLeast('SUPER_ADMIN', 'SUPER_ADMIN'),
    )
    check(
      'Un administrateur ordinaire ne l’atteint pas',
      !roleAtLeast('ADMIN', 'SUPER_ADMIN'),
      'il ne peut donc pas manier l’interrupteur',
    )
    check(
      'Un super administrateur reste administrateur',
      roleAtLeast('SUPER_ADMIN', 'ADMIN'),
      'il garde tous les droits inférieurs',
    )
    check(
      'Le support n’atteint ni l’un ni l’autre',
      !roleAtLeast('SUPPORT', 'ADMIN') && !roleAtLeast('SUPPORT', 'SUPER_ADMIN'),
    )

    // --------------------------------------- Le compte désigné est promu
    const owner = await db.user.findUnique({
      where: { email: 'cherubin0225@gmail.com' },
      select: { role: true, isActive: true },
    })
    check(
      'cherubin0225@gmail.com est super administrateur',
      owner?.role === 'SUPER_ADMIN' && owner.isActive,
      owner?.role ?? 'compte introuvable',
    )

    const superAdmins = await db.user.count({
      where: { role: 'SUPER_ADMIN', isActive: true },
    })
    check(
      'Au moins un super administrateur actif existe',
      superAdmins >= 1,
      `${superAdmins} compte(s)`,
    )
  } finally {
    // Rendre l'espace exactement dans l'état trouvé.
    await db.appSetting.deleteMany({ where: { key: AI_SETTING_KEY } })
    if (initial) {
      await db.appSetting.create({
        data: {
          key: initial.key,
          value: initial.value as never,
          updatedBy: initial.updatedBy,
        },
      })
    }
    console.log('\n(réglage remis dans son état initial)')
  }

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nInterrupteur IA conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
