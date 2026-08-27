import { z } from 'zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { getClient, MODEL, type Usage } from './client'

const MappingSchema = z.object({
  mappings: z.array(
    z.object({
      original: z.string().describe("La catégorie brute telle que saisie."),
      canonical: z
        .string()
        .describe(
          "La catégorie canonique retenue : deux ou trois mots, minuscules, sans accent ni ponctuation.",
        ),
    }),
  ),
})

export type CategoryMapping = { original: string; canonical: string }

const SYSTEM = `Tu normalises des catégories de blocages techniques saisies librement par une équipe support.

Objectif : « webhook », « webhooks », « signature webhook » et « pb de signature » doivent converger vers une même catégorie canonique, pour qu'un problème touchant plusieurs clients devienne visible.

Règles :
- Réutilise une catégorie canonique existante dès qu'elle correspond, même approximativement. N'en crée une nouvelle que si aucune ne convient.
- Format : deux ou trois mots, en minuscules, sans accent ni ponctuation.
- Reste au niveau du sujet technique, pas du symptôme précis : « signature webhook » et non « hash sha256 incorrect sur callback ».
- Renvoie une entrée pour chaque catégorie brute fournie, sans exception.`

export type NormalizeResult = {
  mappings: CategoryMapping[]
  usage: Usage
}

/**
 * Regroupe des catégories libres sous des libellés canoniques. Sans cette
 * étape, la vue « frictions récurrentes » ne rapproche jamais deux clients
 * qui ont pourtant le même problème écrit différemment.
 */
export async function normalizeCategories({
  rawCategories,
  existingCanonical,
}: {
  rawCategories: { category: string; title: string }[]
  existingCanonical: string[]
}): Promise<NormalizeResult> {
  const client = getClient()

  const known =
    existingCanonical.length > 0
      ? existingCanonical.map((c) => `- ${c}`).join('\n')
      : '(aucune pour le moment)'

  const toMap = rawCategories
    .map((row) => `- "${row.category}" (blocage : ${row.title})`)
    .join('\n')

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: {
      format: zodOutputFormat(MappingSchema),
      // Tâche de rapprochement simple : l'effort minimal suffit et coûte
      // une fraction du reste.
      effort: 'low',
    },
    messages: [
      {
        role: 'user',
        content: `Catégories canoniques déjà en usage :\n${known}\n\nCatégories brutes à normaliser :\n${toMap}`,
      },
    ],
  })

  if (!response.parsed_output) {
    throw new Error("La normalisation n'a pas produit de résultat exploitable.")
  }

  return {
    mappings: response.parsed_output.mappings,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  }
}
