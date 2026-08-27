import { CircleHelp, Handshake, MessageSquareText } from 'lucide-react'
import type { ConversationAnalysis } from '@/lib/ai/analyze-conversation'
import { SATISFACTION_LABELS, STAGE_LABELS } from '@/lib/constants'
import { formatDate } from '@/lib/utils'

export type AnalysisRecord = {
  id: string
  completedAt: Date | null
  result: unknown
  import: { fileName: string; messageCount: number } | null
}

type Sourced<T> = T & { source: string; analysedOn: Date | null }

/**
 * Les engagements et les questions sans réponse ne vivent que dans le JSON des
 * analyses : rien ne les matérialise en base. On les ressort ici parce que ce
 * sont précisément les points qui font qu'un client se retrouve sans suite.
 */
export function collectCriticalPoints(analyses: AnalysisRecord[]) {
  const commitments: Sourced<ConversationAnalysis['commitments'][number]>[] = []
  const questions: Sourced<
    ConversationAnalysis['unansweredQuestions'][number]
  >[] = []
  const summaries: { text: string; source: string; analysedOn: Date | null }[] =
    []
  let latestSatisfaction: {
    value: ConversationAnalysis['satisfaction']
    evidence: string | null
    analysedOn: Date | null
  } | null = null
  let latestStage: ConversationAnalysis['detectedStage'] = null

  for (const analysis of analyses) {
    const result = analysis.result as ConversationAnalysis | null
    if (!result) continue

    const source = analysis.import?.fileName ?? 'conversation importée'
    const analysedOn = analysis.completedAt

    for (const commitment of result.commitments ?? []) {
      if (!commitment.fulfilled) {
        commitments.push({ ...commitment, source, analysedOn })
      }
    }
    for (const question of result.unansweredQuestions ?? []) {
      questions.push({ ...question, source, analysedOn })
    }
    if (result.summary) {
      summaries.push({ text: result.summary, source, analysedOn })
    }
    // Les analyses arrivent de la plus récente à la plus ancienne : la
    // première valeur rencontrée est la plus à jour.
    if (!latestSatisfaction && result.satisfaction) {
      latestSatisfaction = {
        value: result.satisfaction,
        evidence: result.satisfactionEvidence,
        analysedOn,
      }
    }
    if (!latestStage && result.detectedStage) {
      latestStage = result.detectedStage
    }
  }

  return { commitments, questions, summaries, latestSatisfaction, latestStage }
}

export function CriticalPoints({
  points,
}: {
  points: ReturnType<typeof collectCriticalPoints>
}) {
  const { commitments, questions, summaries, latestSatisfaction, latestStage } =
    points

  const hasAnything =
    commitments.length > 0 ||
    questions.length > 0 ||
    summaries.length > 0 ||
    latestSatisfaction !== null

  if (!hasAnything) return null

  return (
    <>
      {latestSatisfaction || latestStage ? (
        <section className="break-inside-avoid border-b border-border py-5">
          <h2 className="mb-2 text-sm font-semibold text-ink">
            Lecture de la relation
          </h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {latestStage ? (
              <div>
                <dt className="text-xs text-muted">Étape détectée</dt>
                <dd className="font-medium text-ink">
                  {STAGE_LABELS[latestStage]}
                </dd>
              </div>
            ) : null}
            {latestSatisfaction?.value ? (
              <div>
                <dt className="text-xs text-muted">Satisfaction perçue</dt>
                <dd className="font-medium text-ink">
                  {SATISFACTION_LABELS[latestSatisfaction.value]}
                  {latestSatisfaction.analysedOn
                    ? ` (au ${formatDate(latestSatisfaction.analysedOn)})`
                    : ''}
                </dd>
              </div>
            ) : null}
          </dl>
          {latestSatisfaction?.evidence ? (
            <blockquote className="mt-2 border-l-2 border-border-strong pl-3 text-sm italic text-muted">
              {latestSatisfaction.evidence}
            </blockquote>
          ) : null}
        </section>
      ) : null}

      {commitments.length > 0 ? (
        <Section
          icon={<Handshake className="size-4" />}
          title={`Engagements non tenus (${commitments.length})`}
          hint="Promesses relevées dans les conversations, sans confirmation ultérieure qu'elles aient été honorées."
        >
          <ul className="space-y-2.5">
            {commitments.map((commitment, index) => (
              <li key={index} className="break-inside-avoid text-sm">
                <p className="font-medium text-ink">
                  {commitment.who}
                  <span className="ml-2 text-xs font-normal text-muted">
                    {commitment.side === 'BPAY' ? 'côté BPay' : 'côté client'}
                  </span>
                </p>
                <p className="text-muted">
                  {commitment.what}
                  {commitment.dueMentioned
                    ? ` — annoncé pour ${commitment.dueMentioned}`
                    : ''}
                </p>
                <p className="mt-0.5 text-xs text-faint">
                  Relevé dans « {commitment.source} »
                  {commitment.analysedOn
                    ? `, analysée le ${formatDate(commitment.analysedOn)}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {questions.length > 0 ? (
        <Section
          icon={<CircleHelp className="size-4" />}
          title={`Questions restées sans réponse (${questions.length})`}
          hint="Questions posées par le client auxquelles rien ne répond dans la suite de la conversation."
        >
          <ul className="space-y-2.5">
            {questions.map((question, index) => (
              <li key={index} className="break-inside-avoid text-sm">
                <p className="text-ink">« {question.question} »</p>
                <p className="mt-0.5 text-xs text-faint">
                  {question.author} · {question.askedAt} · relevée dans «{' '}
                  {question.source} »
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {summaries.length > 0 ? (
        <Section
          icon={<MessageSquareText className="size-4" />}
          title="Synthèse des échanges analysés"
        >
          <ul className="space-y-3">
            {summaries.map((summary, index) => (
              <li key={index} className="break-inside-avoid text-sm">
                <p className="whitespace-pre-wrap text-ink">{summary.text}</p>
                <p className="mt-0.5 text-xs text-faint">
                  « {summary.source} »
                  {summary.analysedOn
                    ? ` · analysée le ${formatDate(summary.analysedOn)}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  )
}

function Section({
  icon,
  title,
  hint,
  children,
}: {
  icon: React.ReactNode
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="border-b border-border py-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
        {icon}
        {title}
      </h2>
      {hint ? <p className="mb-3 mt-0.5 text-xs text-muted">{hint}</p> : null}
      <div className={hint ? '' : 'mt-3'}>{children}</div>
    </section>
  )
}
