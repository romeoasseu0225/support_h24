import { createHash } from 'node:crypto'

export type WhatsappMessage = {
  sentAt: Date
  /** null pour les messages système (ajout au groupe, chiffrement, etc.). */
  author: string | null
  body: string
  isSystem: boolean
  isMedia: boolean
}

export type ParseResult = {
  messages: WhatsappMessage[]
  format: 'android' | 'ios' | 'unknown'
  dateOrder: 'DMY' | 'MDY'
  /** Lignes qu'on n'a pas su rattacher à un message. */
  skipped: number
}

// WhatsApp insère des espaces insécables étroits (U+202F) avant AM/PM et des
// marques de lecture gauche-à-droite (U+200E) en début de ligne sur iOS.
const INVISIBLE = /[‎‏‪-‮  ]/g

const ANDROID_LINE =
  /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(?:à\s+)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?\s*[-–]\s+(.*)$/
const IOS_LINE =
  /^\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?\]\s*(.*)$/

/** « Jean Kouassi: bonjour » — un auteur ne contient ni deux-points ni retour ligne. */
const AUTHOR_SPLIT = /^([^:\n]{1,60}):\s([\s\S]*)$/

const MEDIA_MARKERS = [
  'médias omis',
  'media omitted',
  'image omitted',
  'video omitted',
  'audio omitted',
  'sticker omitted',
  'document omis',
  'gif omitted',
  'fichier joint',
  'attached',
]

const SYSTEM_MARKERS = [
  'chiffrés de bout en bout',
  'end-to-end encrypted',
  'a créé ce groupe',
  'created group',
  'a été ajouté',
  'a ajouté',
  'added',
  'a quitté',
  'left',
  'a retiré',
  'removed',
  'a changé',
  'changed the subject',
  'changed this group',
  'security code changed',
  'code de sécurité',
  'les messages sont éphémères',
  'disappearing messages',
]

function contains(haystack: string, needles: string[]): boolean {
  const lower = haystack.toLowerCase()
  return needles.some((needle) => lower.includes(needle))
}

type RawLine = {
  day: number
  month: number
  year: number
  hour: number
  minute: number
  second: number
  meridiem?: string
  rest: string
}

function matchLine(line: string): RawLine | null {
  const match = ANDROID_LINE.exec(line) ?? IOS_LINE.exec(line)
  if (!match) return null

  return {
    day: Number(match[1]),
    month: Number(match[2]),
    year: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: match[6] ? Number(match[6]) : 0,
    meridiem: match[7]?.toLowerCase().replace(/\./g, ''),
    rest: match[8] ?? '',
  }
}

/**
 * Les exports n'indiquent pas leur ordre de date. On tranche sur la première
 * valeur supérieure à 12 : elle ne peut être qu'un jour. Sans indice, on
 * retient jour/mois, l'ordre utilisé partout hors États-Unis.
 */
function detectDateOrder(lines: RawLine[]): 'DMY' | 'MDY' {
  for (const line of lines) {
    if (line.day > 12) return 'DMY'
    if (line.month > 12) return 'MDY'
  }
  return 'DMY'
}

function buildDate(line: RawLine, order: 'DMY' | 'MDY'): Date {
  const day = order === 'DMY' ? line.day : line.month
  const month = order === 'DMY' ? line.month : line.day

  let year = line.year
  if (year < 100) year += year < 70 ? 2000 : 1900

  let hour = line.hour
  if (line.meridiem === 'pm' && hour < 12) hour += 12
  if (line.meridiem === 'am' && hour === 12) hour = 0

  return new Date(year, month - 1, day, hour, line.minute, line.second)
}

export function parseWhatsappExport(raw: string): ParseResult {
  const text = raw.replace(/\r\n?/g, '\n').replace(INVISIBLE, '')
  const lines = text.split('\n')

  const format: ParseResult['format'] = IOS_LINE.test(lines[0] ?? '')
    ? 'ios'
    : ANDROID_LINE.test(lines[0] ?? '')
      ? 'android'
      : 'unknown'

  // Première passe : repérer les entêtes pour déterminer l'ordre des dates.
  const headers: { index: number; raw: RawLine }[] = []
  for (const [index, line] of lines.entries()) {
    const raw = matchLine(line)
    if (raw) headers.push({ index, raw })
  }

  const dateOrder = detectDateOrder(headers.map((h) => h.raw))
  const messages: WhatsappMessage[] = []
  let skipped = 0

  for (const [position, header] of headers.entries()) {
    // Un message peut s'étendre sur plusieurs lignes jusqu'au prochain entête.
    const end = headers[position + 1]?.index ?? lines.length
    const continuation = lines.slice(header.index + 1, end)
    const firstLine = header.raw.rest
    const full = [firstLine, ...continuation].join('\n').trim()

    if (!full) continue

    const split = AUTHOR_SPLIT.exec(full)
    const isSystem = !split || contains(full, SYSTEM_MARKERS)

    messages.push({
      sentAt: buildDate(header.raw, dateOrder),
      author: isSystem ? null : (split?.[1]?.trim() ?? null),
      body: isSystem ? full : (split?.[2]?.trim() ?? ''),
      isSystem,
      isMedia: contains(full, MEDIA_MARKERS),
    })
  }

  // Lignes avant le premier entête : entête de fichier, ou format non reconnu.
  if (headers.length > 0) {
    skipped = lines.slice(0, headers[0]!.index).filter((l) => l.trim()).length
  } else {
    skipped = lines.filter((l) => l.trim()).length
  }

  return { messages, format, dateOrder, skipped }
}

/** Empreinte stable d'un message, pour retrouver où s'est arrêté l'import précédent. */
export function messageFingerprint(message: WhatsappMessage): string {
  return createHash('sha256')
    .update(
      `${message.sentAt.toISOString()}|${message.author ?? ''}|${message.body}`,
    )
    .digest('hex')
}

export type DeltaResult = {
  messages: WhatsappMessage[]
  /** true si on a retrouvé le point d'arrêt exact du précédent import. */
  anchored: boolean
}

/**
 * Ne retient que les messages postérieurs au dernier import. On cherche d'abord
 * l'empreinte exacte du dernier message connu — les exports Android n'ont
 * qu'une précision à la minute, et un filtrage par date perdrait les messages
 * envoyés dans la même minute.
 */
export function incrementalDelta(
  messages: WhatsappMessage[],
  lastFingerprint: string | null,
  lastMessageAt: Date | null,
): DeltaResult {
  if (lastFingerprint) {
    const index = messages.findLastIndex(
      (message) => messageFingerprint(message) === lastFingerprint,
    )
    if (index !== -1) {
      return { messages: messages.slice(index + 1), anchored: true }
    }
  }

  if (lastMessageAt) {
    return {
      messages: messages.filter((m) => m.sentAt > lastMessageAt),
      anchored: false,
    }
  }

  return { messages, anchored: true }
}

const DELETED = /^(ce message a été supprimé|this message was deleted|null)$/i

/**
 * Ce qui vaut la peine d'être envoyé au modèle : ni notice système, ni média
 * absent, ni message supprimé — autant de tokens payés pour rien.
 */
export function usefulMessages(
  messages: WhatsappMessage[],
): WhatsappMessage[] {
  return messages.filter(
    (message) =>
      !message.isSystem &&
      !message.isMedia &&
      message.body &&
      !DELETED.test(message.body.trim()),
  )
}

export function toTranscript(messages: WhatsappMessage[]): string {
  return usefulMessages(messages)
    .map((message) => {
      const stamp = message.sentAt.toISOString().slice(0, 16).replace('T', ' ')
      // Un message par ligne : les retours internes brouilleraient les
      // frontières entre messages pour le modèle comme pour le comptage.
      const body = message.body.replace(/\s*\n\s*/g, ' ')
      return `[${stamp}] ${message.author}: ${body}`
    })
    .join('\n')
}

/** Périmètre d'analyse, appliqué au delta avant tout appel au modèle. */
export type AnalysisScope = 'LAST_DAY' | 'LAST_WEEK' | 'ALL'

export const SCOPE_DAYS: Record<AnalysisScope, number | null> = {
  LAST_DAY: 1,
  LAST_WEEK: 7,
  ALL: null,
}

const TRANSCRIPT_LINE = /^\[(\d{4}-\d{2}-\d{2}) \d{2}:\d{2}\] /

/**
 * Restreint un transcript aux N derniers jours *présents dans la conversation*,
 * pas aux N derniers jours calendaires : un export vieux d'un mois doit rendre
 * sa propre dernière journée, pas un résultat vide.
 */
export function limitTranscriptToDays(
  transcript: string,
  days: number | null,
): string {
  if (days === null || !transcript) return transcript

  const lines = transcript.split('\n')
  const dates = lines
    .map((line) => TRANSCRIPT_LINE.exec(line)?.[1])
    .filter((date): date is string => Boolean(date))

  if (dates.length === 0) return transcript

  const latest = dates.reduce((max, date) => (date > max ? date : max))
  const cutoff = new Date(`${latest}T00:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - (days - 1))
  const cutoffKey = cutoff.toISOString().slice(0, 10)

  // Une ligne sans horodatage est la suite du message précédent : elle suit
  // le sort de celui-ci.
  let keeping = false
  return lines
    .filter((line) => {
      const date = TRANSCRIPT_LINE.exec(line)?.[1]
      if (date) keeping = date >= cutoffKey
      return keeping
    })
    .join('\n')
}

export type TranscriptStats = {
  total: number
  kept: number
  characters: number
  /** Estimation : ~3,5 caractères par token en français. */
  estimatedTokens: number
}

export function transcriptStats(
  messages: WhatsappMessage[],
  transcript: string,
): TranscriptStats {
  return {
    total: messages.length,
    kept: usefulMessages(messages).length,
    characters: transcript.length,
    estimatedTokens: Math.ceil(transcript.length / 3.5),
  }
}
