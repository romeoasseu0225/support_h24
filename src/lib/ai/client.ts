import Anthropic from '@anthropic-ai/sdk'

export const MODEL = 'claude-opus-5'

/** Tarifs Claude Opus 5, en dollars par million de tokens. */
export const PRICING = { input: 5, output: 25 } as const

let cached: Anthropic | null = null

/**
 * Sans clé, toutes les fonctions IA se désactivent proprement : l'import et le
 * suivi doivent continuer de fonctionner sans elles.
 */
export function aiAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY)
}

export function getClient(): Anthropic {
  if (!aiAvailable()) {
    throw new Error(
      "ANTHROPIC_API_KEY absente — les fonctions d'analyse sont désactivées.",
    )
  }
  cached ??= new Anthropic({
    // Un transcript volumineux met du temps à être lu côté serveur ; la valeur
    // par défaut du SDK suffirait, on la rend explicite.
    timeout: 10 * 60 * 1000,
  })
  return cached
}

export type Usage = { inputTokens: number; outputTokens: number }

export function costUsd(usage: Usage): number {
  return (
    (usage.inputTokens * PRICING.input) / 1_000_000 +
    (usage.outputTokens * PRICING.output) / 1_000_000
  )
}

export function formatCost(usd: number): string {
  if (usd < 0.01) return '< 0,01 $'
  return `${usd.toFixed(2).replace('.', ',')} $`
}
