/**
 * Vérifie la balance financière : le découpage du temps, le modèle sur des
 * chiffres construits dont on connaît la réponse, puis la balance réelle
 * établie depuis l'agrégat quotidien.
 * Usage : npx tsx scripts/check-rentabilite.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'
import { closeBpayPool, proactiveDetectionAvailable } from '../src/lib/bpay/readonly'
import { loadProviderRates, type MerchantFinancials, type PeriodTotals } from '../src/lib/bpay/revenue'
import { dailyCoverage } from '../src/lib/bpay/aggregate'
import { loadRentabilite } from '../src/lib/rentabilite/data'
import {
  buildPeriod,
  buckets,
  previousTo,
  GRAINS,
  type Grain,
} from '../src/lib/rentabilite/periods'
import {
  buildPortfolio,
  supportUnits,
  DEFAULT_ASSUMPTIONS,
  EFFORT_UNITS,
  type SupportLoad,
} from '../src/lib/rentabilite/model'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const fcfa = (value: number) => `${Math.round(value).toLocaleString('fr-FR')} F`
const iso = (date: Date) => date.toISOString().slice(0, 10)

// --------------------------------------------------------- Découpage du temps

function testPeriods() {
  console.log('\n— Découpage du temps —\n')

  // Un mercredi, pour que le calcul de la semaine ne tombe pas juste par hasard.
  const wednesday = new Date('2026-03-11T09:30:00Z')

  const day = buildPeriod('jour', 0, wednesday)
  check(
    'Jour : bornes sur la journée en cours',
    iso(day.from) === '2026-03-11' && iso(day.to) === '2026-03-12',
    `${iso(day.from)} → ${iso(day.to)}`,
  )

  const week = buildPeriod('semaine', 0, wednesday)
  check(
    'Semaine : commence le lundi, dure sept jours',
    iso(week.from) === '2026-03-09' && week.totalDays === 7,
    `${iso(week.from)} → ${iso(week.to)}`,
  )
  check(
    'Semaine : la précédente se termine où commence la courante',
    iso(week.previousFrom) === '2026-03-02',
    iso(week.previousFrom),
  )

  // Un dimanche : c'est là que le décalage lundi/dimanche se trahit.
  const sunday = new Date('2026-03-15T12:00:00Z')
  const sundayWeek = buildPeriod('semaine', 0, sunday)
  check(
    'Semaine : un dimanche appartient encore à la semaine du lundi précédent',
    iso(sundayWeek.from) === '2026-03-09',
    iso(sundayWeek.from),
  )

  const month = buildPeriod('mois', 0, wednesday)
  check(
    'Mois : du 1er au 1er du suivant',
    iso(month.from) === '2026-03-01' && iso(month.to) === '2026-04-01',
    `${month.label}`,
  )
  check(
    'Mois : intitulé lisible',
    month.label === 'Mars 2026',
    month.label,
  )

  const year = buildPeriod('annee', 0, wednesday)
  check(
    'Année : du 1er janvier au 1er janvier suivant',
    iso(year.from) === '2026-01-01' && iso(year.to) === '2027-01-01',
    year.label,
  )

  // Feuilletage : reculer d'un cran ne doit pas glisser.
  const janvier = buildPeriod('mois', -2, wednesday)
  check(
    'Feuilletage : deux mois en arrière depuis mars donne janvier',
    janvier.label === 'Janvier 2026',
    janvier.label,
  )
  const yearBefore = buildPeriod('annee', -1, wednesday)
  check(
    'Feuilletage : un an en arrière donne 2025',
    yearBefore.label === '2025',
    yearBefore.label,
  )

  // Comparaison d'une période en cours : le point clé du calcul.
  check(
    'Mois en cours : marqué comme tel',
    month.running && month.elapsedDays === 11 && month.totalDays === 31,
    `${month.elapsedDays} j écoulés sur ${month.totalDays}`,
  )
  const prevEnd = previousTo(month)
  check(
    'Mois en cours : comparé aux 11 premiers jours de février, pas au mois entier',
    iso(prevEnd) === '2026-02-12',
    `février du ${iso(month.previousFrom)} au ${iso(prevEnd)}`,
  )

  const closedMonth = buildPeriod('mois', -1, wednesday)
  check(
    'Mois clos : comparé au mois précédent entier',
    !closedMonth.running && iso(previousTo(closedMonth)) === '2026-02-01',
    `${closedMonth.label} contre ${closedMonth.previousLabel}`,
  )

  // Intervalles d'affichage.
  check(
    'Une année se lit en douze mois',
    buckets(year).length === 12,
    `${buckets(year).length} intervalles`,
  )
  check(
    'Un mois se lit en autant de jours qu’il en compte',
    buckets(month).length === 31,
    `${buckets(month).length} intervalles`,
  )
  check(
    'Une journée seule est remplacée par les sept jours qui la précèdent',
    buckets(day).length === 7,
    `${buckets(day).length} intervalles`,
  )

  check(
    'Les quatre exercices se construisent tous sans erreur',
    GRAINS.every((grain: Grain) => buildPeriod(grain, 0, wednesday).totalDays > 0),
    GRAINS.join(', '),
  )
}

// ------------------------------------------------------- Chiffres construits

function totals(over: Partial<PeriodTotals> = {}): PeriodTotals {
  return {
    transactions: 0,
    successes: 0,
    failures: 0,
    pending: 0,
    volume: 0,
    commission: 0,
    providerCostKnown: 0,
    volumeUnknownCost: 0,
    commissionLost: 0,
    ...over,
  }
}

function merchant(
  id: number,
  name: string,
  current: Partial<PeriodTotals>,
  previous: Partial<PeriodTotals> = {},
  over: Partial<MerchantFinancials> = {},
): MerchantFinancials {
  return {
    merchantId: id,
    name,
    country: 'CI',
    frozen: false,
    serviceActive: true,
    createdAt: new Date('2025-01-01'),
    callbackUrl: 'https://exemple.test/callback',
    current: totals(current),
    previous: totals(previous),
    daily: [],
    mix: [],
    lastTransactionAt: new Date(),
    zeroRateSuccesses: 0,
    ...over,
  }
}

function testModel() {
  console.log('\n— Modèle, sur des chiffres dont on connaît la réponse —\n')

  // Deux marchands au même produit, mais l'un passe par un agrégateur cher.
  // C'est le cas que le chiffre d'affaires seul ne sait pas distinguer.
  const cher = merchant(1, 'Agrégateur cher', {
    transactions: 1000,
    successes: 1000,
    volume: 10_000_000,
    commission: 200_000,
    providerCostKnown: 190_000,
  })
  const bon = merchant(2, 'Agrégateur bon marché', {
    transactions: 1000,
    successes: 1000,
    volume: 10_000_000,
    commission: 200_000,
    providerCostKnown: 50_000,
  })

  const base = buildPortfolio([cher, bon], [], 'Mars 2026', DEFAULT_ASSUMPTIONS)
  const [premier, second] = base.merchants

  check(
    'À commissions égales, le classement suit le bénéfice, pas le chiffre d’affaires',
    premier!.merchantId === 2 && second!.merchantId === 1,
    `1er : ${premier!.name} (${fcfa(premier!.grossMargin)}) devant ${fcfa(second!.grossMargin)}`,
  )
  check(
    'Les commissions, elles, sont bien identiques',
    premier!.commission === second!.commission,
    fcfa(premier!.commission),
  )
  check(
    'Marge unitaire calculée en points',
    second!.marginPoints === 0.1,
    `${second!.marginPoints} point`,
  )
  check(
    'Marge écrasée détectée sur le marchand à l’agrégateur cher',
    second!.causes.some((cause) => cause.code === 'MARGE_ECRASEE'),
    second!.causes.map((c) => c.code).join(', ') || 'aucune cause',
  )
  check(
    'L’intitulé de période est repris dans la balance',
    base.periodLabel === 'Mars 2026',
    base.periodLabel,
  )

  // Bénéfice négatif.
  const perte = merchant(3, 'À perte', {
    transactions: 500,
    successes: 500,
    volume: 5_000_000,
    commission: 50_000,
    providerCostKnown: 80_000,
  })
  const avecPerte = buildPortfolio([cher, bon, perte], [], 'Mars 2026')
  const perteScore = avecPerte.merchants.find((m) => m.merchantId === 3)!
  check(
    'Marge négative repérée et chiffrée',
    perteScore.grossMargin === -30_000 &&
      perteScore.causes[0]?.code === 'MARGE_NEGATIVE',
    `${fcfa(perteScore.grossMargin)}, cause « ${perteScore.causes[0]?.code} »`,
  )
  check(
    'Le marchand à perte ferme la balance',
    perteScore.rank === avecPerte.merchants.length,
    `rang ${perteScore.rank}/${avecPerte.merchants.length}`,
  )
  check('Compteur de marchands déficitaires', avecPerte.lossMakers === 1)

  // Charges de support.
  const load: SupportLoad = {
    merchantId: 2,
    clientId: 'c1',
    clientName: 'Client bavard',
    stage: 'PRODUCTION',
    ownerName: 'Support',
    satisfaction: null,
    contacts: 10,
    blockers: 5,
    openBlockers: 2,
    tasks: 4,
    alerts: 6,
    lastContactAt: null,
  }
  const attendu =
    10 * EFFORT_UNITS.contact +
    5 * EFFORT_UNITS.blocker +
    4 * EFFORT_UNITS.task +
    6 * EFFORT_UNITS.alert
  check(
    'Unités d’effort additionnées selon leurs poids',
    supportUnits(load) === attendu,
    `${supportUnits(load)} unités`,
  )

  const avecCharges = buildPortfolio([cher, bon], [load], 'Mars 2026', {
    supportUnitCost: 5_000,
    defaultProviderRate: 1.5,
  })
  const charge = avecCharges.merchants.find((m) => m.merchantId === 2)!
  check(
    'Les charges de support sont retranchées de la marge brute',
    charge.netMargin === charge.grossMargin - attendu * 5_000,
    `${fcfa(charge.grossMargin)} brut → ${fcfa(charge.netMargin)} net`,
  )

  const cherCharges = buildPortfolio([cher, bon], [load], 'Mars 2026', {
    supportUnitCost: 50_000,
    defaultProviderRate: 1.5,
  })
  check(
    'Une hypothèse de coût plus élevée peut renverser le classement',
    cherCharges.merchants[0]!.merchantId === 1,
    `à 50 000 F l’unité, ${cherCharges.merchants[0]!.name} repasse devant`,
  )

  // Comparaison à la période précédente, aux mêmes hypothèses.
  const avecPasse = merchant(
    9,
    'Avec passé',
    {
      transactions: 100,
      successes: 100,
      volume: 1_000_000,
      commission: 30_000,
      providerCostKnown: 10_000,
    },
    { commission: 60_000, providerCostKnown: 20_000 },
  )
  const compare = buildPortfolio([avecPasse], [], 'Mars 2026')
  const passe = compare.merchants[0]!
  check(
    'Commissions et marge de la période précédente exposées pour comparaison',
    passe.previousCommission === 60_000 && passe.previousGrossMargin === 40_000,
    `${fcfa(passe.previousCommission)} de commissions, ${fcfa(passe.previousGrossMargin)} de marge`,
  )
  check(
    'Recul des commissions détecté',
    passe.causes.some((cause) => cause.code === 'DECLIN'),
    `tendance ${Math.round((passe.trend ?? 0) * 100)} %`,
  )

  // Taux agrégateur inconnu.
  const inconnu = merchant(4, 'Agrégateur non tarifé', {
    transactions: 100,
    successes: 100,
    volume: 1_000_000,
    commission: 30_000,
    volumeUnknownCost: 1_000_000,
  })
  const a1 = buildPortfolio([inconnu], [], 'Mars 2026', {
    supportUnitCost: 0,
    defaultProviderRate: 1,
  })
  const a2 = buildPortfolio([inconnu], [], 'Mars 2026', {
    supportUnitCost: 0,
    defaultProviderRate: 2,
  })
  check(
    'Le taux supposé s’applique à la part non relevée',
    a1.merchants[0]!.providerCost === 10_000 &&
      a2.merchants[0]!.providerCost === 20_000,
    `${fcfa(a1.merchants[0]!.providerCost)} à 1 % · ${fcfa(a2.merchants[0]!.providerCost)} à 2 %`,
  )
  check(
    'Couverture du coût signalée comme nulle',
    a1.merchants[0]!.costCoverage === 0,
  )

  // Échecs, comparés à la médiane et non à un seuil absolu.
  const sain = merchant(5, 'Sain', {
    transactions: 1000,
    successes: 950,
    failures: 50,
    volume: 9_500_000,
    commission: 190_000,
    providerCostKnown: 95_000,
  })
  const malade = merchant(6, 'En échec', {
    transactions: 1000,
    successes: 400,
    failures: 600,
    volume: 4_000_000,
    commission: 80_000,
    providerCostKnown: 40_000,
    commissionLost: 120_000,
  })
  const echecs = buildPortfolio([sain, sain, malade], [], 'Mars 2026')
  const maladeScore = echecs.merchants.find((m) => m.merchantId === 6)!
  check(
    'Taux d’échec anormal détecté par écart à la médiane',
    maladeScore.causes.some((cause) => cause.code === 'ECHECS'),
    maladeScore.causes.map((c) => c.code).join(', '),
  )
  check(
    'Manque à gagner chiffré en marge, pas en produit',
    maladeScore.marginLost === 60_000,
    `${fcfa(maladeScore.marginLost)} de marge sur ${fcfa(maladeScore.commissionLost)} de commissions`,
  )

  // Compte sans activité.
  const mort = merchant(8, 'Inactif', {})
  const avecMort = buildPortfolio([sain, mort], [], 'Mars 2026')
  const mortScore = avecMort.merchants.find((m) => m.merchantId === 8)!
  check(
    'Compte sans transaction marqué dormant, sans autre cause parasite',
    mortScore.causes.length === 1 && mortScore.causes[0]!.code === 'DORMANT',
    mortScore.causes.map((c) => c.code).join(', '),
  )
  check(
    'Aucune division par zéro sur un compte vide',
    Number.isFinite(mortScore.effectiveRate) &&
      Number.isFinite(mortScore.avgTicket) &&
      Number.isFinite(mortScore.successRate),
    `taux ${mortScore.effectiveRate} · panier ${mortScore.avgTicket} · réussite ${mortScore.successRate}`,
  )

  // Cohérence du pied de balance.
  const somme = buildPortfolio([cher, bon, perte, malade], [load], 'Mars 2026')
  const sommeMarges = somme.merchants.reduce((s, m) => s + m.netMargin, 0)
  check(
    'Les totaux égalent la somme des lignes',
    Math.abs(somme.totals.netMargin - sommeMarges) <= somme.merchants.length,
    `${fcfa(somme.totals.netMargin)} contre ${fcfa(sommeMarges)}`,
  )
  check(
    'Les parts de commissions somment à 100 %',
    Math.abs(somme.merchants.reduce((s, m) => s + m.share, 0) - 1) < 1e-9,
  )
}

// ------------------------------------------------------------ Balance réelle

async function testRealBalance() {
  console.log('\n— Balance réelle, depuis l’agrégat quotidien —\n')

  if (!(await proactiveDetectionAvailable())) {
    console.log('Base métier non configurée (Réglages) : contrôle sur la base réelle ignoré.')
    return
  }

  const coverage = await dailyCoverage()
  check(
    'Agrégat quotidien rempli',
    coverage.rows > 0 && coverage.from !== null,
    coverage.from
      ? `${coverage.rows.toLocaleString('fr-FR')} lignes, du ${iso(coverage.from)} au ${iso(coverage.to!)}`
      : 'vide — lancez « npm run rentabilite:backfill -- 24 »',
  )
  if (coverage.rows === 0) return

  const rates = await loadProviderRates()
  check(
    'Taux agrégateurs relevés',
    rates.length > 0,
    rates.map((r) => `${r.identifier} ${r.depot}/${r.retrait} %`).join(' · ') ||
      'aucun relevé',
  )

  // Les quatre exercices doivent tous répondre, et vite : c'est exactement ce
  // que l'agrégat local rend possible.
  for (const grain of GRAINS) {
    const period = buildPeriod(grain, grain === 'jour' ? -1 : 0)
    const started = Date.now()
    const data = await loadRentabilite(period)
    const elapsed = Date.now() - started
    const portfolio = buildPortfolio(
      data.merchants,
      data.loads,
      period.label,
      DEFAULT_ASSUMPTIONS,
    )

    check(
      `${grain.padEnd(8)} — ${period.label}`,
      Number.isFinite(portfolio.totals.netMargin),
      `${fcfa(portfolio.totals.commission)} de commissions · ` +
        `${fcfa(portfolio.totals.grossMargin)} marge brute · ` +
        `${fcfa(portfolio.totals.netMargin)} bénéfice net · ` +
        `${portfolio.activeCount} actifs · ${elapsed} ms`,
    )
  }

  // L'année entière, en détail : c'est la vue qui était impossible avant.
  const year = buildPeriod('annee', 0)
  const data = await loadRentabilite(year)
  const portfolio = buildPortfolio(
    data.merchants,
    data.loads,
    year.label,
    DEFAULT_ASSUMPTIONS,
  )

  check(
    'Aucune valeur non finie dans la balance annuelle',
    portfolio.merchants.every(
      (m) =>
        Number.isFinite(m.netMargin) &&
        Number.isFinite(m.effectiveRate) &&
        Number.isFinite(m.marginPoints) &&
        Number.isFinite(m.successRate),
    ),
  )
  check(
    'Les commissions dépassent le coût des agrégateurs sur l’ensemble',
    portfolio.totals.grossMargin > 0,
    `${fcfa(portfolio.totals.commission)} − ${fcfa(portfolio.totals.providerCost)} = ${fcfa(portfolio.totals.grossMargin)}`,
  )
  check(
    'Taux agrégateur connu sur la majorité du volume',
    portfolio.costCoverage > 0.5,
    `${Math.round(portfolio.costCoverage * 100)} % du volume`,
  )
  check(
    'La courbe annuelle compte douze intervalles',
    portfolio.merchants[0]!.daily.length === 12,
    portfolio.merchants[0]!.daily.map((point) => point.label).join(' '),
  )

  const actifs = portfolio.merchants.filter((m) => m.transactions > 0)

  console.log(`\nBalance ${year.label} — ${actifs.length} marchands actifs`)
  console.log(
    `Commissions ${fcfa(portfolio.totals.commission)} · ` +
      `agrégateurs ${fcfa(portfolio.totals.providerCost)} · ` +
      `marge brute ${fcfa(portfolio.totals.grossMargin)} · ` +
      `support ${fcfa(portfolio.totals.supportCost)} · ` +
      `bénéfice net ${fcfa(portfolio.totals.netMargin)}`,
  )
  console.log(
    `Concentration ${Math.round(portfolio.top3Share * 100)} % sur trois marchands · ` +
      `médianes ${portfolio.medians.effectiveRate} % facturés, ` +
      `${portfolio.medians.marginPoints} pt de marge, ` +
      `${portfolio.medians.successRate} % de réussite.\n`,
  )

  const line = (m: (typeof actifs)[number]) =>
    `${String(m.rank).padStart(3)}. ${m.name.slice(0, 30).padEnd(31)}` +
    `${fcfa(m.netMargin).padStart(15)}` +
    `${` ${m.marginPoints} pt`.padStart(9)}` +
    `  ${m.causes.map((c) => c.code).slice(0, 2).join(',')}`

  console.log('Les cinq premiers :')
  for (const m of actifs.slice(0, 5)) console.log(line(m))

  console.log('\nLes cinq derniers :')
  for (const m of actifs.slice(-5)) console.log(line(m))

  check(
    'Chaque marchand en bas de balance porte au moins une cause',
    actifs.slice(-5).every((m) => m.causes.length > 0),
    `${actifs.filter((m) => m.causes.length > 0).length}/${actifs.length} diagnostiqués`,
  )
}

async function main() {
  testPeriods()
  testModel()
  await testRealBalance()

  console.log(
    failures === 0 ? '\nTout est vert.' : `\n${failures} contrôle(s) en échec.`,
  )
  process.exitCode = failures === 0 ? 0 : 1
}

main()
  .then(async () => {
    await closeBpayPool()
    await db.$disconnect()
  })
  .catch(async (error) => {
    console.error(error)
    await closeBpayPool()
    await db.$disconnect()
    process.exit(1)
  })
