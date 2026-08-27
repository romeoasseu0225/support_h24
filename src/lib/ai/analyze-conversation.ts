import { z } from 'zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { getClient, MODEL, type Usage } from './client'

const STAGES = [
  'CONTACT',
  'CADRAGE',
  'INTEGRATION',
  'SANDBOX',
  'RECETTE',
  'PRODUCTION',
  'SUSPENDED',
  'LOST',
] as const

const SATISFACTIONS = [
  'VERY_SATISFIED',
  'SATISFIED',
  'NEUTRAL',
  'DISSATISFIED',
  'CRITICAL',
] as const

export const AnalysisSchema = z.object({
  summary: z
    .string()
    .describe(
      "Résumé chronologique de la période analysée, en 3 à 6 phrases. Ce qui a avancé, ce qui coince, où en est le dossier.",
    ),
  contactSummary: z
    .string()
    .describe(
      "Une seule phrase factuelle résumant le dernier échange, destinée à pré-remplir le compte rendu de contact.",
    ),
  detectedStage: z
    .enum(STAGES)
    .nullable()
    .describe(
      "Étape d'intégration atteinte d'après la conversation, ou null si la période analysée ne permet pas d'en juger.",
    ),
  stageEvidence: z
    .string()
    .nullable()
    .describe("Citation littérale du message qui justifie l'étape retenue."),
  satisfaction: z
    .enum(SATISFACTIONS)
    .nullable()
    .describe(
      "Satisfaction perçue du client d'après son ton, ou null si aucun signal.",
    ),
  satisfactionEvidence: z
    .string()
    .nullable()
    .describe('Citation littérale justifiant la satisfaction perçue.'),
  blockers: z
    .array(
      z.object({
        title: z.string().describe('Intitulé court du blocage.'),
        description: z.string().describe('Ce qui bloque, en une ou deux phrases.'),
        side: z
          .enum(['BPAY', 'CLIENT', 'THIRD_PARTY'])
          .describe('De quel côté se situe la résolution.'),
        severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
        category: z
          .string()
          .describe(
            "Catégorie technique en deux ou trois mots, en minuscules, sans accent. Exemples : webhooks, authentification, signature, sandbox, documentation.",
          ),
        stillOpen: z
          .boolean()
          .describe("false si la conversation montre que le point a été résolu."),
      }),
    )
    .describe('Points de blocage identifiés dans la conversation.'),
  commitments: z
    .array(
      z.object({
        who: z.string().describe("Qui s'est engagé, tel que nommé dans la conversation."),
        side: z.enum(['BPAY', 'CLIENT']),
        what: z.string().describe("L'engagement pris."),
        dueMentioned: z
          .string()
          .nullable()
          .describe("Échéance annoncée telle qu'exprimée, ou null."),
        fulfilled: z
          .boolean()
          .describe(
            "true seulement si la suite de la conversation montre explicitement que l'engagement a été tenu.",
          ),
      }),
    )
    .describe(
      "Engagements pris de part et d'autre. C'est le point le plus utile : les promesses non tenues sont la première cause d'abandon d'un suivi.",
    ),
  unansweredQuestions: z
    .array(
      z.object({
        author: z.string(),
        question: z.string(),
        askedAt: z.string().describe("Horodatage tel qu'affiché dans le transcript."),
      }),
    )
    .describe(
      "Questions posées par le client restées sans réponse dans la suite de la conversation.",
    ),
  suggestedNextAction: z
    .string()
    .nullable()
    .describe("Prochaine action concrète à mener côté BPay, ou null si rien n'est requis."),
})

export type ConversationAnalysis = z.infer<typeof AnalysisSchema>

const SYSTEM = `Tu analyses des conversations WhatsApp entre l'équipe support de BPay (fournisseur de technologies de paiement) et un client ou partenaire en cours d'intégration technique.

Ton rôle est d'extraire des faits, pas de les interpréter généreusement.

Règles :
- Ne rapporte que ce qui figure dans la conversation. N'invente aucun blocage, engagement ni question.
- Une citation doit être un extrait littéral d'un message, jamais une reformulation.
- Un engagement n'est « tenu » que si un message ultérieur le confirme. Dans le doute, il ne l'est pas.
- Une question est « sans réponse » seulement si rien dans la suite n'y répond, même indirectement.
- Si la période analysée est trop courte ou trop pauvre pour conclure, utilise null plutôt que de deviner.
- Écris en français, dans un registre professionnel et sobre.`

export type AnalysisResult = {
  analysis: ConversationAnalysis
  usage: Usage
}

export async function analyzeConversation({
  transcript,
  clientName,
  currentStage,
  isIncremental,
  previousSummary,
}: {
  transcript: string
  clientName: string
  currentStage: string
  isIncremental: boolean
  previousSummary?: string | null
}): Promise<AnalysisResult> {
  const client = getClient()

  const context = [
    `Client : ${clientName}`,
    `Étape enregistrée dans l'outil : ${currentStage}`,
    isIncremental
      ? "Périmètre : nouveaux messages depuis le dernier import. L'historique antérieur n'est pas fourni."
      : "Périmètre : intégralité de la conversation exportée.",
    previousSummary
      ? `\nRésumé de la période précédente, pour contexte :\n${previousSummary}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    system: SYSTEM,
    thinking: { type: 'adaptive' },
    output_config: {
      format: zodOutputFormat(AnalysisSchema),
      // L'extraction est sensible : rater une question sans réponse vide la
      // fonctionnalité de son intérêt. On ne descend pas l'effort ici.
      effort: 'high',
    },
    messages: [
      {
        role: 'user',
        content: `${context}\n\n--- CONVERSATION ---\n${transcript}`,
      },
    ],
  })

  if (!response.parsed_output) {
    throw new Error("L'analyse n'a pas produit de résultat exploitable.")
  }

  return {
    analysis: response.parsed_output,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  }
}
