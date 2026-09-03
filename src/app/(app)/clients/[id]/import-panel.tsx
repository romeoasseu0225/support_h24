'use client'

import { useActionState, useState, useTransition } from 'react'
import {
  AlertCircle,
  Check,
  CircleHelp,
  FileText,
  Handshake,
  LoaderCircle,
  MessageSquareText,
  Sparkles,
  Upload,
} from 'lucide-react'
import {
  BLOCKER_SEVERITY_LABELS,
  BLOCKER_SIDE_LABELS,
  SATISFACTION_LABELS,
  STAGE_LABELS,
} from '@/lib/constants'
import { Badge, Button, Card, CardHeader } from '@/components/ui'
import type { AnalysisScope } from '@/lib/whatsapp/parse'
import {
  applyAnalysisBlockers,
  importConversation,
  runAnalysis,
  type AnalysisState,
  type ImportState,
  type ScopeOption,
} from './import-actions'

/**
 * `aiAvailable` a été retirée des propriétés : elle doublonnait
 * `state.imported.aiReady`, que l'action d'import calcule avec la même
 * fonction (`aiUsable()`). La valeur du serveur est la bonne : elle est
 * évaluée au moment de l'import, donc elle tient compte d'un interrupteur IA
 * basculé depuis l'ouverture de la page.
 */
export function ImportPanel({ clientId }: { clientId: string }) {
  const [state, formAction, uploading] = useActionState<ImportState, FormData>(
    importConversation,
    {},
  )
  const [analysis, setAnalysis] = useState<AnalysisState>({})
  const [analyzing, startAnalysis] = useTransition()
  // Le dernier jour par défaut : c'est ce qui appelle une réaction, et c'est
  // le périmètre le moins cher.
  const [scope, setScope] = useState<AnalysisScope>('LAST_DAY')

  return (
    <Card>
      <CardHeader
        title="Importer une conversation WhatsApp"
        description="Seuls les messages postérieurs au dernier import sont analysés."
      />

      <form action={formAction} className="space-y-3 px-5 py-4">
        <input type="hidden" name="clientId" value={clientId} />

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            name="file"
            accept=".txt,text/plain"
            required
            className="flex-1 text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary hover:file:bg-primary-soft/70"
          />
          <Button type="submit" variant="secondary" disabled={uploading}>
            {uploading ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            Lire le fichier
          </Button>
        </div>

        <p className="text-xs text-muted">
          Dans WhatsApp : menu du groupe → <em>Plus</em> →{' '}
          <em>Exporter la discussion</em> → <em>Sans les médias</em>.
        </p>

        {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
        {state.notice ? <Alert tone="muted">{state.notice}</Alert> : null}
      </form>

      {state.imported ? (
        <div className="border-t border-border bg-subtle px-5 py-4">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Stat label="Messages nouveaux" value={state.imported.newMessages} />
            <Stat label="Contenu utile" value={state.imported.usefulMessages} />
          </dl>

          {!state.imported.anchored ? (
            <p className="mt-3 text-xs text-warn">
              Le point d’arrêt du précédent import n’a pas été retrouvé (export
              tronqué ?). Le découpage s’est fait sur la date — quelques messages
              ont pu être repris ou omis.
            </p>
          ) : null}

          {!state.imported.aiReady ? (
            <Alert tone="muted">
              Import conservé. L’analyse nécessite <code>ANTHROPIC_API_KEY</code>{' '}
              dans le fichier .env.
            </Alert>
          ) : (
            <ScopeChooser
              scopes={state.imported.scopes}
              scope={scope}
              onScope={setScope}
              analyzing={analyzing}
              done={Boolean(analysis.analysis)}
              onRun={() =>
                startAnalysis(async () => {
                  setAnalysis(await runAnalysis(state.imported!.importId, scope))
                })
              }
            />
          )}

          {analysis.error ? (
            <Alert tone="danger">{analysis.error}</Alert>
          ) : null}
        </div>
      ) : null}

      {analysis.analysis && analysis.analysisId ? (
        <AnalysisReport
          analysis={analysis.analysis}
          analysisId={analysis.analysisId}
          clientId={clientId}
          cost={analysis.cost}
        />
      ) : null}
    </Card>
  )
}

const SCOPE_LABELS: Record<AnalysisScope, { label: string; hint: string }> = {
  LAST_DAY: {
    label: 'Dernier jour',
    hint: 'La dernière journée de discussion présente dans le fichier.',
  },
  LAST_WEEK: {
    label: '7 derniers jours',
    hint: 'La dernière semaine de discussion.',
  },
  ALL: {
    label: 'Tout le nouveau',
    hint: 'Tous les messages depuis le dernier import.',
  },
}

function ScopeChooser({
  scopes,
  scope,
  onScope,
  analyzing,
  done,
  onRun,
}: {
  scopes: ScopeOption[]
  scope: AnalysisScope
  onScope: (scope: AnalysisScope) => void
  analyzing: boolean
  done: boolean
  onRun: () => void
}) {
  const current = scopes.find((option) => option.scope === scope)
  const empty = (current?.messages ?? 0) === 0

  return (
    <div className="mt-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
        Période à analyser
      </p>

      <div className="grid gap-2 sm:grid-cols-3">
        {scopes.map((option) => {
          const active = option.scope === scope
          const disabled = option.messages === 0
          return (
            <button
              key={option.scope}
              type="button"
              disabled={disabled || done}
              onClick={() => onScope(option.scope)}
              className={`rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? 'border-primary bg-primary-soft'
                  : 'border-border bg-surface hover:border-border-strong'
              }`}
            >
              <span className="block text-sm font-medium text-ink">
                {SCOPE_LABELS[option.scope].label}
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                {option.messages} message{option.messages > 1 ? 's' : ''} ·{' '}
                {option.estimatedCost}
              </span>
            </button>
          )
        })}
      </div>

      <p className="mt-2 text-xs text-muted">
        {SCOPE_LABELS[scope].hint}
        {current?.latestDay
          ? ` Journée la plus récente : ${current.latestDay}.`
          : ''}{' '}
        L’import conserve l’intégralité des messages — la période ne limite que
        ce qui est envoyé au modèle, donc ce que vous payez.
      </p>

      <Button
        className="mt-3"
        disabled={analyzing || done || empty}
        onClick={onRun}
      >
        {analyzing ? (
          <>
            <LoaderCircle className="size-4 animate-spin" />
            Analyse en cours…
          </>
        ) : (
          <>
            <Sparkles className="size-4" />
            Lancer l’analyse ({current?.estimatedCost ?? '—'})
          </>
        )}
      </Button>
    </div>
  )
}

function AnalysisReport({
  analysis,
  analysisId,
  clientId,
  cost,
}: {
  analysis: NonNullable<AnalysisState['analysis']>
  analysisId: string
  clientId: string
  cost?: string
}) {
  const [selected, setSelected] = useState<number[]>(
    analysis.blockers.map((_, index) => index).filter((index) => analysis.blockers[index]!.stillOpen),
  )
  const [created, setCreated] = useState<number | null>(null)
  const [applying, startApply] = useTransition()

  function toggle(index: number) {
    setSelected((current) =>
      current.includes(index)
        ? current.filter((i) => i !== index)
        : [...current, index],
    )
  }

  const unfulfilled = analysis.commitments.filter((c) => !c.fulfilled)

  return (
    <div className="border-t border-border">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h3 className="text-sm font-semibold text-ink">Analyse</h3>
        {cost ? (
          <span className="text-xs text-muted">Coût réel : {cost}</span>
        ) : null}
      </div>

      <Section icon={<MessageSquareText className="size-4" />} title="Résumé">
        <p className="whitespace-pre-wrap text-sm text-ink">{analysis.summary}</p>

        <div className="mt-3 flex flex-wrap gap-2">
          {analysis.detectedStage ? (
            <Badge tone="primary">
              Étape détectée : {STAGE_LABELS[analysis.detectedStage]}
            </Badge>
          ) : null}
          {analysis.satisfaction ? (
            <Badge
              tone={
                ['DISSATISFIED', 'CRITICAL'].includes(analysis.satisfaction)
                  ? 'danger'
                  : 'success'
              }
            >
              Satisfaction : {SATISFACTION_LABELS[analysis.satisfaction]}
            </Badge>
          ) : null}
        </div>

        {analysis.stageEvidence ? (
          <Quote>{analysis.stageEvidence}</Quote>
        ) : null}
        {analysis.satisfactionEvidence ? (
          <Quote>{analysis.satisfactionEvidence}</Quote>
        ) : null}
      </Section>

      {unfulfilled.length > 0 ? (
        <Section
          icon={<Handshake className="size-4" />}
          title={`Engagements non tenus (${unfulfilled.length})`}
        >
          <ul className="space-y-2">
            {unfulfilled.map((commitment, index) => (
              <li key={index} className="text-sm">
                <span className="font-medium text-ink">{commitment.who}</span>
                <Badge
                  tone={commitment.side === 'BPAY' ? 'danger' : 'warn'}
                  className="ml-2"
                >
                  {commitment.side === 'BPAY' ? 'Côté BPay' : 'Côté client'}
                </Badge>
                <span className="mt-0.5 block text-muted">
                  {commitment.what}
                  {commitment.dueMentioned
                    ? ` — annoncé pour ${commitment.dueMentioned}`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {analysis.unansweredQuestions.length > 0 ? (
        <Section
          icon={<CircleHelp className="size-4" />}
          title={`Questions restées sans réponse (${analysis.unansweredQuestions.length})`}
        >
          <ul className="space-y-2">
            {analysis.unansweredQuestions.map((question, index) => (
              <li key={index} className="text-sm">
                <span className="text-ink">« {question.question} »</span>
                <span className="mt-0.5 block text-xs text-muted">
                  {question.author} · {question.askedAt}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {analysis.blockers.length > 0 ? (
        <Section
          icon={<AlertCircle className="size-4" />}
          title={`Blocages repérés (${analysis.blockers.length})`}
        >
          <p className="mb-3 text-xs text-muted">
            Décochez ce qui ne doit pas entrer dans le dossier — rien n’est créé
            sans validation.
          </p>
          <ul className="space-y-2">
            {analysis.blockers.map((blocker, index) => (
              <li key={index}>
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={selected.includes(index)}
                    onChange={() => toggle(index)}
                    disabled={created !== null}
                    className="mt-1 size-4 rounded border-border-strong text-primary focus:ring-primary/30"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">
                        {blocker.title}
                      </span>
                      <Badge
                        tone={
                          blocker.severity === 'CRITICAL' ? 'danger' : 'warn'
                        }
                      >
                        {BLOCKER_SEVERITY_LABELS[blocker.severity]}
                      </Badge>
                      <Badge>{BLOCKER_SIDE_LABELS[blocker.side]}</Badge>
                      <Badge>{blocker.category}</Badge>
                      {!blocker.stillOpen ? (
                        <Badge tone="success">Résolu dans la conversation</Badge>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">
                      {blocker.description}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>

          {created === null ? (
            <Button
              className="mt-4"
              variant="secondary"
              disabled={applying || selected.length === 0}
              onClick={() =>
                startApply(async () => {
                  const result = await applyAnalysisBlockers(
                    analysisId,
                    selected,
                  )
                  setCreated(result.created)
                })
              }
            >
              {applying ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : null}
              Créer {selected.length} blocage{selected.length > 1 ? 's' : ''}
            </Button>
          ) : (
            <div className="mt-4 space-y-2">
              <p className="flex items-center gap-2 text-sm text-success">
                <Check className="size-4" />
                {created} blocage{created > 1 ? 's' : ''} ajouté
                {created > 1 ? 's' : ''} au dossier.
              </p>
              <a
                href={`/clients/${clientId}/rapport?source=AI`}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
              >
                <FileText className="size-4" />
                Voir le rapport des blocages issus des conversations
              </a>
            </div>
          )}
        </Section>
      ) : null}

      {analysis.suggestedNextAction ? (
        <Section icon={<Sparkles className="size-4" />} title="Action suggérée">
          <p className="text-sm text-ink">{analysis.suggestedNextAction}</p>
          <p className="mt-2 text-xs text-muted">
            Compte rendu proposé, à recopier dans « J’ai eu un contact » :
          </p>
          <p className="mt-1 rounded-lg bg-subtle px-3 py-2 text-sm text-ink">
            {analysis.contactSummary}
          </p>
        </Section>
      ) : null}
    </div>
  )
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="border-b border-border px-5 py-4 last:border-b-0">
      <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
        {icon}
        {title}
      </h4>
      {children}
    </section>
  )
}

function Quote({ children }: { children: React.ReactNode }) {
  return (
    <blockquote className="mt-2 border-l-2 border-border-strong pl-3 text-sm italic text-muted">
      {children}
    </blockquote>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  )
}

function Alert({
  tone,
  children,
}: {
  tone: 'danger' | 'muted'
  children: React.ReactNode
}) {
  const classes =
    tone === 'danger'
      ? 'bg-danger-soft text-danger'
      : 'bg-subtle text-muted'
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${classes}`}
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
