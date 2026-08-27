import { z } from 'zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { getClient, MODEL, type Usage } from './client'
import type { AnomalyKind, Severity } from '../bpay/detectors'

const DraftSchema = z.object({
  diagnosis: z
    .string()
    .describe(
      "Ce qui se passe réellement, en une ou deux phrases, à l'usage de l'équipe support — pas du client.",
    ),
  responsibility: z
    .enum(['BPAY', 'CLIENT', 'PROVIDER', 'UNKNOWN'])
    .describe(
      "À qui incombe la résolution, d'après les seuls chiffres fournis. UNKNOWN si les données ne permettent pas de trancher.",
    ),
  clientMessage: z
    .string()
    .describe(
      "Message à envoyer au client sur WhatsApp. Français, vouvoiement, 3 à 5 phrases, sans formule creuse.",
    ),
  internalNextStep: z
    .string()
    .describe("Ce que le support doit faire de son côté, en une phrase."),
  shouldContactClient: z
    .boolean()
    .describe(
      "false si prévenir le client n'apporte rien ou l'inquiéterait sans raison — par exemple une anomalie purement interne, ou trop mineure.",
    ),
})

export type ProactiveDraft = z.infer<typeof DraftSchema>

const SYSTEM = `Tu assistes l'équipe support de BPay, fournisseur de technologies de paiement en Afrique de l'Ouest (mobile money : Orange Money, Wave, MTN, Moov).

On te transmet une anomalie détectée automatiquement sur les transactions du jour d'un marchand. Ton rôle est de préparer une prise de contact **avant** que le client ne s'en aperçoive et ne se plaigne.

Règles :
- Ne t'appuie que sur les chiffres fournis. N'invente ni cause, ni délai de résolution, ni engagement.
- Si les chiffres ne suffisent pas à désigner un responsable, dis-le : responsibility = UNKNOWN.
- Sur du mobile money, un échec vient très souvent du client final qui ne valide pas la demande sur son téléphone. Ne présente donc jamais un taux d'échec élevé comme une panne certaine.
- Une panne opérateur n'est pas la faute du marchand : ne formule rien qui le laisserait croire.
- Le message client est factuel et rassurant, sans jargon interne, sans excuse excessive, sans promesse de délai. Il dit ce qu'on a constaté, ce qu'on fait, et ce qu'on attend du client s'il y a lieu.
- Ne mentionne jamais de montants ni de numéros de téléphone.
- Si prévenir le client n'apporte rien, mets shouldContactClient à false et explique pourquoi dans internalNextStep.`

const KIND_CONTEXT: Record<AnomalyKind, string> = {
  STUCK_TRANSACTIONS:
    "Des transactions restent en statut PROCESSING ou PENDING bien au-delà du délai normal. Elles n'ont ni abouti ni échoué : le client peut avoir débité son utilisateur final sans confirmation.",
  FAILURE_RATE_SPIKE:
    "Le taux d'échec du marchand aujourd'hui s'écarte nettement de son habitude des 7 derniers jours. La cause peut être technique de son côté, chez l'opérateur, ou un changement de son trafic.",
  PROVIDER_OUTAGE:
    "Les échecs sont concentrés sur un mode de paiement et un fournisseur, chez plusieurs marchands à la fois. C'est un incident opérateur, pas un problème d'intégration.",
  MISSING_CALLBACK_URL:
    "Le marchand n'a aucune URL de callback configurée alors qu'il traite des transactions. Il ne peut recevoir aucune notification automatique de BPay.",
  CALLBACK_NOT_DELIVERED:
    "Des paiements ont abouti mais la notification correspondante n'a pas été envoyée au marchand. De son côté, la transaction semble absente alors que l'argent est passé.",
}

export type DraftResult = { draft: ProactiveDraft; usage: Usage }

export async function draftProactiveMessage({
  kind,
  severity,
  title,
  merchantName,
  facts,
  clientName,
  clientStage,
}: {
  kind: AnomalyKind
  severity: Severity
  title: string
  merchantName: string | null
  facts: Record<string, string | number>
  clientName?: string | null
  clientStage?: string | null
}): Promise<DraftResult> {
  const client = getClient()

  const factLines = Object.entries(facts)
    .map(([key, value]) => `- ${key} : ${value}`)
    .join('\n')

  const content = [
    `Type d'anomalie : ${kind}`,
    `Contexte : ${KIND_CONTEXT[kind]}`,
    `Gravité estimée : ${severity}`,
    `Constat : ${title}`,
    merchantName ? `Compte marchand : ${merchantName}` : null,
    clientName ? `Dossier de suivi : ${clientName}` : null,
    clientStage ? `Étape d'intégration : ${clientStage}` : null,
    '',
    'Chiffres relevés aujourd\'hui :',
    factLines,
  ]
    .filter((line) => line !== null)
    .join('\n')

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: {
      format: zodOutputFormat(DraftSchema),
      // Rédaction courte à partir de faits déjà établis : l'effort maximal
      // n'apporterait rien ici, et ce message part potentiellement 20 fois par jour.
      effort: 'medium',
    },
    messages: [{ role: 'user', content }],
  })

  if (!response.parsed_output) {
    throw new Error("La rédaction n'a pas produit de résultat exploitable.")
  }

  return {
    draft: response.parsed_output,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  }
}
