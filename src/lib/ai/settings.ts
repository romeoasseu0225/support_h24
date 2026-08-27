import { db } from '../db'
import { aiAvailable } from './client'

export const AI_SETTING_KEY = 'ai.enabled'

export type AiStatus = {
  /** Une clé ANTHROPIC_API_KEY est présente dans l'environnement. */
  keyPresent: boolean
  /** Un super administrateur n'a pas coupé la fonction. */
  enabled: boolean
  /** Les deux à la fois : la seule condition qui autorise un appel au modèle. */
  usable: boolean
  updatedAt: Date | null
  updatedBy: string | null
}

/**
 * L'analyse IA est active par défaut : tant qu'aucun réglage n'existe, la
 * seule condition est la présence d'une clé. Il faut une décision explicite
 * d'un super administrateur pour la couper.
 */
export async function getAiStatus(): Promise<AiStatus> {
  const keyPresent = aiAvailable()

  const setting = await db.appSetting
    .findUnique({ where: { key: AI_SETTING_KEY } })
    .catch(() => null)

  const enabled = setting ? (setting.value as { enabled?: boolean }).enabled !== false : true

  return {
    keyPresent,
    enabled,
    usable: keyPresent && enabled,
    updatedAt: setting?.updatedAt ?? null,
    updatedBy: setting?.updatedBy ?? null,
  }
}

/** Raccourci pour les gardes : peut-on appeler le modèle maintenant ? */
export async function aiUsable(): Promise<boolean> {
  return (await getAiStatus()).usable
}

/** Message unique, pour que toutes les fonctions expliquent la même chose. */
export async function aiUnavailableReason(): Promise<string | null> {
  const status = await getAiStatus()
  if (status.usable) return null
  if (!status.enabled) {
    return "L'analyse IA a été désactivée par un super administrateur (Réglages)."
  }
  return "ANTHROPIC_API_KEY n'est pas renseignée — les fonctions d'analyse sont indisponibles."
}

export async function setAiEnabled(
  enabled: boolean,
  updatedBy: string,
): Promise<void> {
  await db.appSetting.upsert({
    where: { key: AI_SETTING_KEY },
    update: { value: { enabled }, updatedBy },
    create: { key: AI_SETTING_KEY, value: { enabled }, updatedBy },
  })
}
