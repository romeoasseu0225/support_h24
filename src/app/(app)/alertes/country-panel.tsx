import { Globe } from 'lucide-react'
import { readCountryBreakdown } from '@/lib/bpay/countries'
import { Badge, Card, CardHeader, EmptyState } from '@/components/ui'

/**
 * Répartition des transactions du jour par pays du marchand.
 *
 * Elle a sa place sur cette page parce qu'elle donne aux alertes le contexte
 * qui leur manque : une alerte dit qu'un marchand décroche, ce tableau dit si
 * tout un pays décroche avec lui. Un incident d'opérateur mobile national se
 * lit ici en une ligne, là où il faudrait sinon recouper marchand par marchand.
 */

const PCT = new Intl.NumberFormat('fr-FR', {
  style: 'percent',
  maximumFractionDigits: 1,
})
const NB = new Intl.NumberFormat('fr-FR')
const MONTANT = new Intl.NumberFormat('fr-FR', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

/**
 * Seuils d'alerte visuelle. Ils sont volontairement plus permissifs que ceux
 * des détecteurs : ici on colore une ligne pour attirer l'œil, on ne crée pas
 * d'alerte. Un faux positif coûte un regard, pas une notification.
 */
const ECHEC_ELEVE = 0.25
const ECHEC_MOYEN = 0.1
const ATTENTE_ELEVEE = 0.15

export async function CountryPanel() {
  let pays: Awaited<ReturnType<typeof readCountryBreakdown>>
  try {
    pays = await readCountryBreakdown()
  } catch (error) {
    // La base métier est distante et partagée : son indisponibilité ne doit pas
    // emporter la page des alertes, qui vit dans une autre base.
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return (
      <Card className="mb-6">
        <CardHeader
          title="Transactions par pays"
          description="La base métier n’a pas répondu."
        />
        <p className="px-5 pb-4 text-sm text-muted">{message}</p>
      </Card>
    )
  }

  if (pays.length === 0) {
    return (
      <Card className="mb-6">
        <CardHeader title="Transactions par pays" />
        <EmptyState
          icon={<Globe className="size-8" />}
          title="Aucune transaction aujourd’hui"
          description="Le tableau se remplira dès la première transaction de la journée."
        />
      </Card>
    )
  }

  const total = pays.reduce((somme, p) => somme + p.total, 0)

  return (
    <Card className="mb-6" data-tour="alertes.pays">
      <CardHeader
        title="Transactions par pays"
        description={`${NB.format(total)} transactions aujourd’hui, réparties sur ${
          pays.length
        } ${pays.length > 1 ? 'pays' : 'pays'}. Le pays est celui du marchand.`}
      />

      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className="border-b border-border bg-subtle text-left">
              <Th>Pays</Th>
              <Th className="text-right">Transactions</Th>
              <Th className="text-right">Abouties</Th>
              <Th className="text-right">Échecs</Th>
              <Th className="text-right">En attente</Th>
              {/*
                L'unité est portée par l'en-tête, une seule fois, comme dans la
                balance. Accolée à chaque cellule, la forme compacte donnait
                « 78,4 M F » — deux abréviations collées que personne ne lit
                comme « millions de francs ».
              */}
              <Th className="text-right">Volume (FCFA)</Th>
              <Th className="text-right">Marchands</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pays.map((p) => (
              <tr key={p.code || 'inconnu'} className="transition-colors hover:bg-subtle">
                <td className="px-4 py-3">
                  <div className="font-medium text-ink">{p.label}</div>
                  {/* Le code brut reste visible : c'est lui qui figure en base,
                      et c'est par lui qu'on retrouve une saisie inhabituelle. */}
                  <div className="text-xs text-faint">
                    {p.code ? p.code.toUpperCase() : '—'}
                  </div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-ink">
                  {NB.format(p.total)}
                  <Part valeur={p.total} total={total} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-muted">
                  {NB.format(p.successes)}
                </td>
                <td className="px-4 py-3 text-right">
                  <Taux valeur={p.failures} part={p.failureRate} seuil={ECHEC_ELEVE} moyen={ECHEC_MOYEN} />
                </td>
                <td className="px-4 py-3 text-right">
                  <Taux
                    valeur={p.pending}
                    part={p.pendingRate}
                    seuil={ATTENTE_ELEVEE}
                    moyen={ATTENTE_ELEVEE}
                    tonMoyen="warn"
                  />
                </td>
                <td
                  className="px-4 py-3 text-right tabular-nums text-muted"
                  // La forme compacte arrondit : le montant exact reste
                  // accessible au survol, sans encombrer la colonne.
                  title={`${NB.format(Math.round(p.volume))} FCFA`}
                >
                  {p.volume > 0 ? MONTANT.format(p.volume) : '—'}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-muted">
                  {NB.format(p.merchants)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function Th({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <th className={`px-4 py-2.5 text-xs font-medium text-muted ${className}`}>
      {children}
    </th>
  )
}

/** Part du pays dans le total du jour, sous le nombre brut. */
function Part({ valeur, total }: { valeur: number; total: number }) {
  if (total === 0) return null
  return (
    <span className="ml-1.5 text-xs font-normal text-faint">
      {PCT.format(valeur / total)}
    </span>
  )
}

/**
 * Un compteur et sa part, coloré au-delà d'un seuil.
 *
 * Le nombre seul induit en erreur : six échecs sur six transactions est un
 * incident, six sur trois mille ne l'est pas. La part est donc toujours
 * affichée à côté, et c'est elle qui décide de la couleur.
 */
function Taux({
  valeur,
  part,
  seuil,
  moyen,
  tonMoyen = 'warn',
}: {
  valeur: number
  part: number
  seuil: number
  moyen: number
  tonMoyen?: 'warn' | 'danger'
}) {
  if (valeur === 0) {
    return <span className="tabular-nums text-faint">—</span>
  }

  const ton = part >= seuil ? 'danger' : part >= moyen ? tonMoyen : 'neutral'

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="tabular-nums text-muted">{NB.format(valeur)}</span>
      <Badge tone={ton}>{PCT.format(part)}</Badge>
    </span>
  )
}
