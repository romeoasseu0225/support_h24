'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react'
import type { MerchantFinancials } from '@/lib/bpay/revenue'
import {
  buildPortfolio,
  CAUSE_LABELS,
  DEFAULT_ASSUMPTIONS,
  EFFORT_UNITS,
  type Cause,
  type CauseSeverity,
  type CostAssumptions,
  type MerchantScore,
  type SupportLoad,
} from '@/lib/rentabilite/model'
import { GRAIN_LABELS, GRAINS, type Grain } from '@/lib/rentabilite/periods'
import { cn } from '@/lib/utils'
import { recomputeRentabilite } from './actions'
import {
  accounting,
  amount,
  count,
  money,
  moneyFull,
  percent,
  pts,
  shortName,
  variation,
} from './format'

// ------------------------------------------------------------------- Outils

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => setReduced(query.matches)
    apply()
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [])
  return reduced
}

/**
 * Fait converger un nombre vers sa nouvelle valeur.
 *
 * Réservé aux lignes du compte de résultat consolidé — sept nombres. Sur les
 * cent quarante lignes de la balance, ce serait autant de boucles d'animation
 * pour une information que le classement porte déjà.
 */
function useCountUp(value: number, reduced: boolean, duration = 520): number {
  const [display, setDisplay] = useState(value)
  const displayRef = useRef(value)

  useEffect(() => {
    if (reduced) {
      displayRef.current = value
      return
    }

    const from = displayRef.current
    if (from === value) return

    const start = performance.now()
    let frame = 0

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const current = from + (value - from) * eased
      displayRef.current = current
      setDisplay(current)
      if (progress < 1) frame = requestAnimationFrame(step)
      else displayRef.current = value
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, duration, reduced])

  return reduced ? value : display
}

// ---------------------------------------------------------------- Fragments

/** Nombre en écriture comptable : négatifs entre parenthèses et en rouge. */
function Figure({
  value,
  strong,
  className,
}: {
  value: number
  strong?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'tabular-nums',
        value < 0 ? 'text-danger' : strong ? 'text-ink' : 'text-muted',
        strong && 'font-semibold',
        className,
      )}
    >
      {accounting(value)}
    </span>
  )
}

function Trend({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="text-faint tabular-nums">—</span>
  }
  const up = value >= 0
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 tabular-nums',
        up ? 'text-success' : 'text-danger',
      )}
    >
      {up ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
      {variation(value)}
    </span>
  )
}

/** Courbe d'évolution, tracée sobrement : un trait, pas un graphique boursier. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2 || values.every((value) => value === 0)) {
    return <div className="h-5 w-20" aria-hidden />
  }

  const max = Math.max(...values)
  const min = Math.min(...values, 0)
  const range = max - min || 1
  const step = 78 / (values.length - 1)

  const line = values
    .map((value, index) => {
      const x = 1 + index * step
      const y = 18 - ((value - min) / range) * 15
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg viewBox="0 0 80 20" className="h-5 w-20" aria-hidden>
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
        strokeLinecap="round"
        className="text-primary"
      />
    </svg>
  )
}

const SEVERITY_STYLES: Record<CauseSeverity, string> = {
  CRITICAL: 'bg-danger-soft text-danger ring-danger/25',
  HIGH: 'bg-warn-soft text-warn ring-warn/25',
  MEDIUM: 'bg-subtle text-muted ring-border',
  LOW: 'bg-subtle text-faint ring-border',
}

function CauseChip({ cause }: { cause: Cause }) {
  return (
    <span
      title={cause.detail}
      className={cn(
        'inline-flex items-center rounded px-1.5 py-px text-[10px] font-medium ring-1 ring-inset',
        SEVERITY_STYLES[cause.severity],
      )}
    >
      {CAUSE_LABELS[cause.code]}
    </span>
  )
}

// --------------------------------------------------------- Compte de résultat

function ResultLine({
  label,
  value,
  previous,
  tone = 'normal',
  reduced,
  note,
}: {
  label: string
  value: number
  previous?: number
  tone?: 'normal' | 'subtotal' | 'total'
  reduced: boolean
  note?: string
}) {
  const animated = useCountUp(value, reduced)
  const delta =
    previous !== undefined && previous !== 0 ? (value - previous) / previous : null

  return (
    <div
      className={cn(
        'flex items-baseline gap-4 px-5 py-2',
        // Filet simple au-dessus d'un sous-total, filet double au-dessus du
        // résultat : la convention comptable, qui se lit sans légende.
        tone === 'subtotal' && 'border-t border-border-strong',
        tone === 'total' && 'border-t-[3px] border-double border-ink/40',
      )}
    >
      <span
        className={cn(
          'min-w-0 flex-1 text-sm',
          tone === 'total'
            ? 'font-semibold tracking-wide text-ink uppercase'
            : tone === 'subtotal'
              ? 'font-medium text-ink'
              : 'text-muted',
        )}
      >
        {label}
        {note ? (
          <span className="ml-2 text-xs font-normal text-faint">{note}</span>
        ) : null}
      </span>

      <span className="w-20 shrink-0 text-right text-xs">
        {delta !== null ? <Trend value={delta} /> : null}
      </span>

      <span
        className={cn(
          'w-40 shrink-0 text-right tabular-nums',
          tone === 'total' ? 'text-lg' : 'text-sm',
        )}
      >
        <Figure value={animated} strong={tone !== 'normal'} />
      </span>
    </div>
  )
}

// ------------------------------------------------------------------ Colonnes

type SortKey =
  | 'netMargin'
  | 'grossMargin'
  | 'commission'
  | 'providerCost'
  | 'supportCost'
  | 'volume'
  | 'transactions'
  | 'marginRate'
  | 'trend'

const COLUMNS: {
  key: SortKey
  label: string
  title: string
}[] = [
  { key: 'transactions', label: 'Transactions', title: 'Nombre de transactions sur la période, abouties ou non' },
  { key: 'volume', label: 'Montant encaissé', title: 'Somme des transactions abouties' },
  { key: 'commission', label: 'Commissions', title: 'Commissions prélevées sur ces transactions' },
  { key: 'providerCost', label: 'Coût agrégateur', title: 'Reversé au fournisseur de paiement sur ces mêmes transactions' },
  { key: 'grossMargin', label: 'Marge brute', title: 'Commissions moins coût agrégateur' },
  { key: 'supportCost', label: 'Charges support', title: 'Coût du suivi sur la période' },
  { key: 'netMargin', label: 'Bénéfice net', title: 'Marge brute moins charges de support' },
  { key: 'marginRate', label: 'Taux', title: 'Bénéfice net rapporté aux commissions' },
  { key: 'trend', label: 'Δ', title: 'Variation des commissions face à la période précédente' },
]

function marginRate(merchant: MerchantScore): number {
  return merchant.commission > 0
    ? (merchant.netMargin / merchant.commission) * 100
    : 0
}

function sortValue(merchant: MerchantScore, key: SortKey): number {
  if (key === 'trend') return merchant.trend ?? Number.NEGATIVE_INFINITY
  if (key === 'marginRate') return marginRate(merchant)
  // Les charges se classent par leur poids : la plus lourde en tête.
  if (key === 'providerCost' || key === 'supportCost') return -merchant[key]
  return merchant[key]
}

// ------------------------------------------------------------------- Balance

export type BalanceProps = {
  merchants: MerchantFinancials[]
  loads: SupportLoad[]
  grain: Grain
  offset: number
  periodLabel: string
  previousLabel: string
  running: boolean
  elapsedDays: number
  totalDays: number
  computedAt: string
  refreshed: boolean
  coverageFrom: string | null
  ms: number
  providerRates: {
    identifier: string
    depot: number
    retrait: number
  }[]
  unpricedProviders: string[]
  /** Vrai si la période demandée précède le début de l'historique repris. */
  beyondCoverage: boolean
}

export function Balance({
  merchants,
  loads,
  grain,
  offset,
  periodLabel,
  previousLabel,
  running,
  elapsedDays,
  totalDays,
  computedAt,
  refreshed,
  coverageFrom,
  ms,
  providerRates,
  unpricedProviders,
  beyondCoverage,
}: BalanceProps) {
  const reduced = useReducedMotion()

  const [assumptions, setAssumptions] = useState<CostAssumptions>(DEFAULT_ASSUMPTIONS)
  const [showAssumptions, setShowAssumptions] = useState(false)
  const [sort, setSort] = useState<SortKey>('netMargin')
  const [ascending, setAscending] = useState(false)
  const [scope, setScope] = useState<'actifs' | 'benefice' | 'perte' | 'tous'>('actifs')
  const [query, setQuery] = useState('')
  const [opened, setOpened] = useState<number | null>(null)
  const [pending, startTransition] = useTransition()

  const now = useMemo(() => new Date(computedAt).getTime(), [computedAt])

  const portfolio = useMemo(
    () => buildPortfolio(merchants, loads, periodLabel, assumptions, now),
    [merchants, loads, periodLabel, assumptions, now],
  )

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = portfolio.merchants.filter((merchant) => {
      if (scope === 'actifs' && merchant.transactions === 0) return false
      if (scope === 'benefice' && !(merchant.netMargin > 0)) return false
      if (scope === 'perte' && !(merchant.netMargin < 0 && merchant.transactions > 0)) {
        return false
      }
      if (!needle) return true
      return (
        merchant.name.toLowerCase().includes(needle) ||
        merchant.support?.clientName.toLowerCase().includes(needle) ||
        String(merchant.merchantId) === needle
      )
    })

    const direction = ascending ? 1 : -1
    return [...filtered].sort(
      (a, b) => (sortValue(a, sort) - sortValue(b, sort)) * direction,
    )
  }, [portfolio.merchants, scope, query, sort, ascending])

  // Le pied de balance additionne ce qui est affiché, pas le portefeuille
  // entier : un total qui ne correspond pas aux lignes visibles est un total
  // faux du point de vue du lecteur.
  const shown = useMemo(
    () =>
      visible.reduce(
        (acc, merchant) => ({
          transactions: acc.transactions + merchant.transactions,
          volume: acc.volume + merchant.volume,
          commission: acc.commission + merchant.commission,
          providerCost: acc.providerCost + merchant.providerCost,
          grossMargin: acc.grossMargin + merchant.grossMargin,
          supportCost: acc.supportCost + merchant.supportCost,
          netMargin: acc.netMargin + merchant.netMargin,
        }),
        {
          transactions: 0,
          volume: 0,
          commission: 0,
          providerCost: 0,
          grossMargin: 0,
          supportCost: 0,
          netMargin: 0,
        },
      ),
    [visible],
  )

  const previousTotals = useMemo(
    () =>
      portfolio.merchants.reduce(
        (acc, merchant) => ({
          commission: acc.commission + merchant.previousCommission,
          grossMargin: acc.grossMargin + merchant.previousGrossMargin,
        }),
        { commission: 0, grossMargin: 0 },
      ),
    [portfolio.merchants],
  )

  const toggleSort = useCallback(
    (key: SortKey) => {
      if (key === sort) setAscending((value) => !value)
      else {
        setSort(key)
        setAscending(false)
      }
    },
    [sort],
  )

  const href = (nextGrain: Grain, nextOffset: number) =>
    `/rentabilite?g=${nextGrain}&o=${nextOffset}`

  const scopes = [
    { key: 'actifs' as const, label: 'Actifs' },
    { key: 'benefice' as const, label: 'Bénéficiaires' },
    { key: 'perte' as const, label: 'Déficitaires' },
    { key: 'tous' as const, label: 'Tous' },
  ]

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------------- Exercice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <div className="flex rounded-lg ring-1 ring-border-strong ring-inset">
          {GRAINS.map((entry) => (
            <Link
              key={entry}
              href={href(entry, 0)}
              scroll={false}
              className={cn(
                'px-3 py-1.5 text-sm font-medium transition-colors first:rounded-l-lg last:rounded-r-lg',
                grain === entry
                  ? 'bg-primary text-white'
                  : 'text-muted hover:bg-subtle hover:text-ink',
              )}
            >
              {GRAIN_LABELS[entry]}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <Link
            href={href(grain, offset - 1)}
            scroll={false}
            aria-label="Période précédente"
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            <ChevronLeft className="size-4" />
          </Link>

          <div className="min-w-52 px-2 text-center">
            <p className="text-sm font-semibold text-ink">{periodLabel}</p>
            <p className="text-xs text-muted">
              {running
                ? `en cours — ${elapsedDays} j sur ${totalDays}`
                : `comparé à ${previousLabel}`}
            </p>
          </div>

          <Link
            href={href(grain, Math.min(0, offset + 1))}
            scroll={false}
            aria-disabled={offset >= 0}
            className={cn(
              'rounded-md p-1.5 transition-colors',
              offset >= 0
                ? 'pointer-events-none text-faint/40'
                : 'text-muted hover:bg-subtle hover:text-ink',
            )}
          >
            <ChevronRight className="size-4" />
          </Link>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => setShowAssumptions((value) => !value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-inset transition-colors',
              showAssumptions
                ? 'bg-primary-soft text-primary ring-primary/25'
                : 'text-muted ring-border-strong hover:bg-subtle hover:text-ink',
            )}
          >
            <SlidersHorizontal className="size-3.5" />
            Hypothèses
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Imprimer la balance"
            className="rounded-lg p-2 text-muted ring-1 ring-border-strong ring-inset transition-colors hover:bg-subtle hover:text-ink"
          >
            <Printer className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => startTransition(() => recomputeRentabilite())}
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted ring-1 ring-border-strong ring-inset transition-colors hover:bg-subtle hover:text-ink disabled:opacity-50"
          >
            <RefreshCw className={cn('size-3.5', pending && 'animate-spin')} />
            {pending ? 'Calcul…' : 'Actualiser'}
          </button>
        </div>
      </div>

      {beyondCoverage ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-warn/25 bg-warn-soft px-4 py-3">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
          <p className="text-sm text-ink/80">
            Cette période précède le début de l’historique repris
            {coverageFrom ? ` (${coverageFrom})` : ''}. Les chiffres affichés
            sont incomplets. Pour remonter plus loin :{' '}
            <code className="rounded bg-surface px-1 py-0.5 text-xs ring-1 ring-inset ring-border">
              npm run rentabilite:backfill -- 36
            </code>
          </p>
        </div>
      ) : null}

      {showAssumptions ? (
        <Assumptions
          assumptions={assumptions}
          onChange={setAssumptions}
          providerRates={providerRates}
          unpricedProviders={unpricedProviders}
          coverage={portfolio.costCoverage}
          supportCost={portfolio.totals.supportCost}
        />
      ) : null}

      {/* --------------------------------------------- Compte de résultat */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-3">
          <h2 className="text-sm font-semibold text-ink">
            Compte de résultat — {periodLabel}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Montants en FCFA
            {running
              ? `, période en cours comparée aux ${elapsedDays} premiers jours de ${previousLabel.toLowerCase()}`
              : `, comparé à ${previousLabel.toLowerCase()}`}
            .
          </p>
        </div>

        <div className="py-1">
          <ResultLine
            label="Commissions sur transactions"
            value={portfolio.totals.commission}
            previous={previousTotals.commission || undefined}
            reduced={reduced}
            note={`${count(portfolio.totals.successes)} transactions abouties sur ${count(portfolio.totals.transactions)}`}
          />
          <ResultLine
            label="Coût des agrégateurs"
            value={-portfolio.totals.providerCost}
            reduced={reduced}
            note={`taux relevé sur ${Math.round(portfolio.costCoverage * 100)} % du montant encaissé`}
          />
          <ResultLine
            label="Marge brute"
            value={portfolio.totals.grossMargin}
            previous={previousTotals.grossMargin || undefined}
            tone="subtotal"
            reduced={reduced}
          />
          <ResultLine
            label="Charges de support"
            value={-portfolio.totals.supportCost}
            reduced={reduced}
            note="effort de suivi valorisé"
          />
          <ResultLine
            label="Bénéfice net"
            value={portfolio.totals.netMargin}
            tone="total"
            reduced={reduced}
          />
        </div>

        <div className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
          <Indicator
            label="Marchands bénéficiaires"
            value={`${portfolio.merchants.filter((m) => m.netMargin > 0).length}`}
            note={`sur ${portfolio.activeCount} actifs`}
          />
          <Indicator
            label="Marchands déficitaires"
            value={`${portfolio.lossMakers}`}
            note="bénéfice net négatif"
            tone={portfolio.lossMakers > 0 ? 'danger' : 'normal'}
          />
          <Indicator
            label="Taux de marge"
            value={
              portfolio.totals.commission > 0
                ? percent(
                    (portfolio.totals.netMargin / portfolio.totals.commission) * 100,
                    1,
                  )
                : '—'
            }
            note="bénéfice net / commissions"
          />
          <Indicator
            label="Concentration"
            value={percent(portfolio.top3Share * 100, 0)}
            note="des commissions sur 3 marchands"
          />
        </div>
      </div>

      {/* ------------------------------------------------ Balance détaillée */}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">Balance par marchand</h2>

          <div className="flex rounded-lg ring-1 ring-border-strong ring-inset print:hidden">
            {scopes.map((entry) => (
              <button
                key={entry.key}
                type="button"
                onClick={() => setScope(entry.key)}
                className={cn(
                  'px-2.5 py-1 text-xs font-medium transition-colors first:rounded-l-lg last:rounded-r-lg',
                  scope === entry.key
                    ? 'bg-subtle text-ink'
                    : 'text-muted hover:text-ink',
                )}
              >
                {entry.label}
              </button>
            ))}
          </div>

          <label className="relative ml-auto w-48 print:hidden">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filtrer"
              aria-label="Filtrer un marchand"
              className="w-full rounded-lg border border-border-strong bg-surface py-1 pr-2 pl-7 text-xs text-ink placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border-strong">
                <th className="w-10 px-3 py-2 text-right text-[10px] font-semibold tracking-wide text-faint uppercase">
                  #
                </th>
                <th className="px-3 py-2 text-left text-[10px] font-semibold tracking-wide text-faint uppercase">
                  Marchand
                </th>
                <th className="w-24 px-3 py-2 text-left text-[10px] font-semibold tracking-wide text-faint uppercase">
                  Évolution
                </th>
                {COLUMNS.map((column) => (
                  <th
                    key={column.key}
                    className="px-3 py-2 text-right text-[10px] font-semibold tracking-wide text-faint uppercase"
                  >
                    <button
                      type="button"
                      title={column.title}
                      onClick={() => toggleSort(column.key)}
                      className={cn(
                        'inline-flex items-center gap-1 uppercase transition-colors hover:text-ink',
                        sort === column.key && 'text-primary',
                      )}
                    >
                      {column.label}
                      {sort === column.key ? (
                        ascending ? (
                          <ArrowUp className="size-3" />
                        ) : (
                          <ArrowDown className="size-3" />
                        )
                      ) : null}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {visible.map((merchant) => (
                <LedgerRow
                  key={merchant.merchantId}
                  merchant={merchant}
                  medians={portfolio.medians}
                  open={opened === merchant.merchantId}
                  onToggle={() =>
                    setOpened((current) =>
                      current === merchant.merchantId ? null : merchant.merchantId,
                    )
                  }
                  assumptions={assumptions}
                />
              ))}

              {visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={COLUMNS.length + 3}
                    className="px-4 py-12 text-center text-sm text-muted"
                  >
                    Aucun marchand ne correspond à ce filtre.
                  </td>
                </tr>
              ) : null}
            </tbody>

            {visible.length > 0 ? (
              <tfoot>
                <tr className="border-t-[3px] border-double border-ink/40 bg-subtle">
                  <td />
                  <td className="px-3 py-2.5 text-sm font-semibold text-ink">
                    Total — {visible.length}{' '}
                    {visible.length > 1 ? 'marchands' : 'marchand'}
                  </td>
                  <td />
                  <td className="px-3 py-2.5 text-right text-sm font-semibold text-ink tabular-nums">
                    {count(shown.transactions)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm">
                    <Figure value={shown.volume} strong />
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm">
                    <Figure value={shown.commission} strong />
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm">
                    <Figure value={-shown.providerCost} strong />
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm">
                    <Figure value={shown.grossMargin} strong />
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm">
                    <Figure value={-shown.supportCost} strong />
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm">
                    <Figure value={shown.netMargin} strong />
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm font-semibold text-muted tabular-nums">
                    {shown.commission > 0
                      ? percent((shown.netMargin / shown.commission) * 100, 1)
                      : '—'}
                  </td>
                  <td />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </div>

      <p className="text-xs text-faint">
        Balance établie le{' '}
        {new Date(computedAt).toLocaleString('fr-FR', {
          dateStyle: 'long',
          timeStyle: 'short',
        })}
        {refreshed ? ', après resynchronisation des derniers jours' : ''} · lecture
        en {count(ms)} ms · marge calculée avant les charges de structure de BPay.
      </p>
    </div>
  )
}

function Indicator({
  label,
  value,
  note,
  tone = 'normal',
}: {
  label: string
  value: string
  note: string
  tone?: 'normal' | 'danger'
}) {
  return (
    <div className="bg-surface px-4 py-3">
      <p className="text-[10px] font-semibold tracking-wide text-faint uppercase">
        {label}
      </p>
      <p
        className={cn(
          'mt-0.5 text-lg font-semibold tabular-nums',
          tone === 'danger' ? 'text-danger' : 'text-ink',
        )}
      >
        {value}
      </p>
      <p className="text-xs text-faint">{note}</p>
    </div>
  )
}

// ---------------------------------------------------------------- Ligne

function LedgerRow({
  merchant,
  medians,
  open,
  onToggle,
  assumptions,
}: {
  merchant: MerchantScore
  medians: { effectiveRate: number; marginPoints: number; successRate: number }
  open: boolean
  onToggle: () => void
  assumptions: CostAssumptions
}) {
  const rate = marginRate(merchant)
  const series = merchant.daily.map((point) => point.commission)

  return (
    <>
      <tr
        onClick={onToggle}
        className={cn(
          'cursor-pointer border-b border-border transition-colors',
          open ? 'bg-primary-soft/40' : 'hover:bg-subtle',
        )}
      >
        <td className="px-3 py-2.5 text-right text-xs text-faint tabular-nums">
          {merchant.rank}
        </td>

        <td className="max-w-[260px] px-3 py-2.5">
          <div className="flex items-center gap-2">
            <ChevronRight
              className={cn(
                'size-3.5 shrink-0 text-faint transition-transform duration-200',
                open && 'rotate-90',
              )}
            />
            <span className="truncate font-medium text-ink">
              {shortName(merchant.name)}
            </span>
            {merchant.frozen ? (
              <span className="shrink-0 rounded bg-danger-soft px-1 text-[9px] font-semibold text-danger uppercase">
                gelé
              </span>
            ) : null}
          </div>
          {merchant.causes.length > 0 ? (
            <div className="mt-1 ml-5 flex flex-wrap gap-1">
              {merchant.causes.slice(0, 2).map((cause) => (
                <CauseChip key={cause.code} cause={cause} />
              ))}
              {merchant.causes.length > 2 ? (
                <span className="text-[10px] text-faint">
                  +{merchant.causes.length - 2}
                </span>
              ) : null}
            </div>
          ) : null}
        </td>

        <td className="px-3 py-2.5">
          <Sparkline values={series} />
        </td>

        <td
          className="px-3 py-2.5 text-right text-muted tabular-nums"
          title={`${count(merchant.successes)} abouties · ${count(merchant.failures)} échouées`}
        >
          {merchant.transactions > 0 ? count(merchant.transactions) : '—'}
        </td>

        <td className="px-3 py-2.5 text-right" title={moneyFull(merchant.volume)}>
          <Figure value={merchant.volume} />
        </td>
        <td className="px-3 py-2.5 text-right">
          <Figure value={merchant.commission} />
        </td>
        <td className="px-3 py-2.5 text-right">
          <Figure value={-merchant.providerCost} />
        </td>
        <td className="px-3 py-2.5 text-right">
          <Figure value={merchant.grossMargin} />
        </td>
        <td className="px-3 py-2.5 text-right">
          <Figure value={-merchant.supportCost} />
        </td>
        <td className="px-3 py-2.5 text-right">
          <Figure value={merchant.netMargin} strong />
        </td>
        <td
          className={cn(
            'px-3 py-2.5 text-right tabular-nums',
            rate < 0 ? 'text-danger' : 'text-muted',
          )}
        >
          {merchant.commission > 0 ? percent(rate, 0) : '—'}
        </td>
        <td className="px-3 py-2.5 text-right text-xs">
          <Trend value={merchant.trend} />
        </td>
      </tr>

      {open ? (
        <tr className="border-b border-border bg-subtle/60">
          <td colSpan={COLUMNS.length + 3} className="px-4 py-4">
            <MerchantDetail
              merchant={merchant}
              medians={medians}
              assumptions={assumptions}
            />
          </td>
        </tr>
      ) : null}
    </>
  )
}

// -------------------------------------------------------------- Sous-compte

function MerchantDetail({
  merchant,
  medians,
  assumptions,
}: {
  merchant: MerchantScore
  medians: { effectiveRate: number; marginPoints: number; successRate: number }
  assumptions: CostAssumptions
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr_1.2fr]">
      <section>
        <h4 className="text-[10px] font-semibold tracking-wide text-muted uppercase">
          Indicateurs
        </h4>
        <dl className="mt-2 space-y-1.5 text-sm">
          <Row
            label="Taux facturé"
            value={percent(merchant.effectiveRate)}
            note={`médiane ${percent(medians.effectiveRate)}`}
          />
          <Row
            label="Taux agrégateur"
            value={percent(merchant.providerRate)}
            note={`connu sur ${Math.round(merchant.costCoverage * 100)} % du volume`}
          />
          <Row
            label="Marge unitaire"
            value={pts(merchant.marginPoints)}
            note={`médiane ${pts(medians.marginPoints)}`}
          />
          <Row
            label="Réussite"
            value={
              merchant.transactions === 0 ? '—' : percent(merchant.successRate, 0)
            }
            note={`${count(merchant.failures)} échecs`}
          />
          <Row
            label="Panier moyen"
            value={merchant.avgTicket > 0 ? amount(merchant.avgTicket) : '—'}
            note={`${count(merchant.successes)} abouties`}
          />
          <Row
            label="Effort de suivi"
            value={
              merchant.supportUnits > 0
                ? `${merchant.supportUnits.toFixed(1)} u.`
                : '—'
            }
            note={`à ${count(assumptions.supportUnitCost)} F l’unité`}
          />
        </dl>

        {merchant.support ? (
          <Link
            href={`/clients/${merchant.support.clientId}`}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            {merchant.support.clientName}
            <ExternalLink className="size-3.5" />
          </Link>
        ) : (
          <p className="mt-3 text-xs text-faint">Aucun dossier de suivi rattaché.</p>
        )}
      </section>

      <section>
        <h4 className="text-[10px] font-semibold tracking-wide text-muted uppercase">
          Par agrégateur et sens
        </h4>
        {merchant.mix.length === 0 ? (
          <p className="mt-2 text-sm text-faint">Aucun mouvement sur la période.</p>
        ) : (
          <table className="mt-2 w-full text-xs">
            <thead>
              <tr className="text-faint">
                <th className="py-1 text-left font-medium">Canal</th>
                <th className="py-1 text-right font-medium">Facturé</th>
                <th className="py-1 text-right font-medium">Reversé</th>
                <th className="py-1 text-right font-medium">Marge</th>
              </tr>
            </thead>
            <tbody>
              {merchant.mix.slice(0, 8).map((row) => {
                const gap =
                  row.providerRate === null
                    ? null
                    : Math.round((row.merchantRate - row.providerRate) * 10) / 10
                return (
                  <tr
                    key={`${row.provider}-${row.type}`}
                    className="border-t border-border"
                  >
                    <td className="py-1.5 text-ink">
                      {row.provider} · {row.type}
                    </td>
                    <td className="py-1.5 text-right text-muted tabular-nums">
                      {percent(row.merchantRate)}
                    </td>
                    <td className="py-1.5 text-right text-muted tabular-nums">
                      {row.providerRate === null ? '?' : percent(row.providerRate)}
                    </td>
                    <td
                      className={cn(
                        'py-1.5 text-right tabular-nums',
                        gap === null
                          ? 'text-faint'
                          : gap > 0
                            ? 'text-success'
                            : 'text-danger',
                      )}
                    >
                      {gap === null ? '—' : pts(gap)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h4 className="text-[10px] font-semibold tracking-wide text-muted uppercase">
          Ce qui retient le bénéfice
        </h4>
        {merchant.causes.length === 0 ? (
          <p className="mt-2 text-sm text-faint">
            Rien à signaler : taux, réussite et coût de suivi sont dans les clous
            du portefeuille.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {merchant.causes.map((cause) => (
              <li
                key={cause.code}
                className="rounded-lg border border-border bg-surface p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-medium text-ink">
                    {CAUSE_LABELS[cause.code]}
                  </span>
                  {cause.impact ? (
                    <span className="shrink-0 text-xs font-semibold text-danger tabular-nums">
                      {money(cause.impact)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {cause.detail}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-faint">
                  → {cause.action}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function Row({
  label,
  value,
  note,
}: {
  label: string
  value: string
  note: string
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">
        <span className="font-medium text-ink tabular-nums">{value}</span>
        <span className="ml-2 text-xs text-faint">{note}</span>
      </dd>
    </div>
  )
}

// -------------------------------------------------------------- Hypothèses

function Assumptions({
  assumptions,
  onChange,
  providerRates,
  unpricedProviders,
  coverage,
  supportCost,
}: {
  assumptions: CostAssumptions
  onChange: (value: CostAssumptions) => void
  providerRates: BalanceProps['providerRates']
  unpricedProviders: string[]
  coverage: number
  supportCost: number
}) {
  return (
    <div className="rounded-xl border border-border bg-surface px-5 py-4">
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr_1.2fr]">
        <div>
          <label
            htmlFor="cout-unitaire"
            className="flex items-baseline justify-between text-sm font-medium text-ink"
          >
            Coût d’une unité de support
            <span className="text-primary tabular-nums">
              {count(assumptions.supportUnitCost)} F
            </span>
          </label>
          <input
            id="cout-unitaire"
            type="range"
            min={0}
            max={25_000}
            step={500}
            value={assumptions.supportUnitCost}
            onChange={(event) =>
              onChange({ ...assumptions, supportUnitCost: Number(event.target.value) })
            }
            className="mt-2 w-full accent-[var(--color-primary)]"
          />
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Une unité ≈ une demi-heure. Un échange en vaut {EFFORT_UNITS.contact},
            un blocage {EFFORT_UNITS.blocker}, une relance {EFFORT_UNITS.task}, une
            alerte {EFFORT_UNITS.alert}. Total sur la période : {money(supportCost)}.
          </p>
        </div>

        <div>
          <label
            htmlFor="taux-defaut"
            className="flex items-baseline justify-between text-sm font-medium text-ink"
          >
            Taux agrégateur supposé
            <span className="text-primary tabular-nums">
              {assumptions.defaultProviderRate.toFixed(1).replace('.', ',')} %
            </span>
          </label>
          <input
            id="taux-defaut"
            type="range"
            min={0}
            max={4}
            step={0.1}
            value={assumptions.defaultProviderRate}
            onChange={(event) =>
              onChange({
                ...assumptions,
                defaultProviderRate: Number(event.target.value),
              })
            }
            className="mt-2 w-full accent-[var(--color-primary)]"
          />
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            Appliqué aux {Math.round((1 - coverage) * 100)} % du volume dont aucun
            relevé ne donne le coût réel
            {unpricedProviders.length > 0 ? ` (${unpricedProviders.join(', ')})` : ''}.
          </p>
        </div>

        <div className="rounded-lg bg-subtle p-3">
          <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            Taux agrégateurs relevés
          </p>
          <ul className="mt-2 space-y-1 text-xs">
            {providerRates.map((rate) => (
              <li key={rate.identifier} className="flex justify-between gap-3">
                <span className="font-medium text-ink">{rate.identifier}</span>
                <span className="text-muted tabular-nums">
                  dépôt {percent(rate.depot, 2)} · retrait {percent(rate.retrait, 2)}
                </span>
              </li>
            ))}
            {providerRates.length === 0 ? (
              <li className="text-faint">Aucun relevé disponible.</li>
            ) : null}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-faint">
            Issus du dernier relevé de <code>provider_balance_snapshots</code>. Les
            charges de structure de BPay — infrastructure, licences, impayés — ne
            sont pas dans la base et n’entrent donc pas dans ces marges.
          </p>
        </div>
      </div>
    </div>
  )
}
