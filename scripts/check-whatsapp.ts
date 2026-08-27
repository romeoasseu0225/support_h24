/**
 * Vérifie le parseur d'exports WhatsApp sur les formats réellement rencontrés.
 * Usage : npx tsx scripts/check-whatsapp.ts
 */
import {
  incrementalDelta,
  messageFingerprint,
  limitTranscriptToDays,
  parseWhatsappExport,
  SCOPE_DAYS,
  toTranscript,
  transcriptStats,
} from '../src/lib/whatsapp/parse'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

// --------------------------------------------------------------- Android (FR)

const android = [
  "24/08/2026, 09:12 - Les messages et les appels sont chiffrés de bout en bout.",
  '24/08/2026, 09:15 - Awa Diallo: Bonjour, nous démarrons l’intégration cette semaine.',
  '24/08/2026, 09:16 - Yao Kouamé: Parfait, je vous envoie les clés sandbox.',
  '24/08/2026, 09:16 - Yao Kouamé: <Médias omis>',
  '25/08/2026, 14:02 - Awa Diallo: On a une erreur sur la signature du webhook.',
  'Le hash calculé ne correspond pas à celui reçu.',
  'On a suivi la doc pourtant.',
  '25/08/2026, 14:30 - Yao Kouamé: Je regarde ça et je reviens vers vous demain.',
  '26/08/2026, 10:00 - Awa Diallo a été ajouté',
].join('\n')

const a = parseWhatsappExport(android)
check('Android — format détecté', a.format === 'android', a.format)
check('Android — ordre des dates', a.dateOrder === 'DMY', a.dateOrder)
check('Android — 7 messages (2 lignes de continuation absorbées)', a.messages.length === 7, String(a.messages.length))
check('Android — notice de chiffrement en système', a.messages[0]!.isSystem)
check('Android — auteur extrait', a.messages[1]!.author === 'Awa Diallo', String(a.messages[1]!.author))
check('Android — média marqué', a.messages[3]!.isMedia)
check('Android — ajout au groupe en système', a.messages[6]!.isSystem)

const multiline = a.messages[4]!
check(
  'Android — message multi-lignes recollé',
  multiline.body.includes('hash calculé') && multiline.body.includes('doc pourtant'),
)
check(
  'Android — date/heure correctes',
  multiline.sentAt.getDate() === 25 &&
    multiline.sentAt.getMonth() === 7 &&
    multiline.sentAt.getHours() === 14,
  multiline.sentAt.toISOString(),
)

// ------------------------------------------------------------------- iOS (EN)

const ios = [
  '[08/24/2026, 9:15:03 AM] Awa Diallo: Good morning',
  '[08/24/2026, 1:20:44 PM] Yao Kouame: Sending the keys now',
  '[12/24/2026, 3:00:00 PM] Awa Diallo: Merry christmas',
].join('\n')

const i = parseWhatsappExport(ios)
check('iOS — format détecté', i.format === 'ios', i.format)
check('iOS — 3 messages', i.messages.length === 3, String(i.messages.length))
check(
  'iOS — ordre mois/jour déduit (24 > 12 en 2e position)',
  i.dateOrder === 'MDY',
  i.dateOrder,
)
check(
  'iOS — AM conservé',
  i.messages[0]!.sentAt.getHours() === 9,
  String(i.messages[0]!.sentAt.getHours()),
)
check(
  'iOS — PM converti en 13h',
  i.messages[1]!.sentAt.getHours() === 13,
  String(i.messages[1]!.sentAt.getHours()),
)
check(
  'iOS — mois correct (août)',
  i.messages[0]!.sentAt.getMonth() === 7,
  String(i.messages[0]!.sentAt.getMonth() + 1),
)

// ------------------------------- Espaces insécables insérés par WhatsApp iOS

const narrow = '[24/08/2026, 2:05:00 PM] Awa Diallo: test'
const n = parseWhatsappExport(narrow)
check(
  'Espace insécable étroit avant PM géré',
  n.messages.length === 1 && n.messages[0]!.sentAt.getHours() === 14,
  n.messages[0] ? String(n.messages[0].sentAt.getHours()) : 'aucun message',
)

// ------------------------------------------- Deux-points dans le corps du texte

const colon = '24/08/2026, 09:15 - Yao Kouamé: URL : https://api.bpay.com/v1/pay'
const c = parseWhatsappExport(colon)
check(
  'Auteur coupé au premier deux-points seulement',
  c.messages[0]!.author === 'Yao Kouamé' &&
    c.messages[0]!.body === 'URL : https://api.bpay.com/v1/pay',
  `${c.messages[0]!.author} / ${c.messages[0]!.body}`,
)

// --------------------------------------------------------------- Incrémental

const anchor = messageFingerprint(a.messages[3]!)
const delta = incrementalDelta(a.messages, anchor, a.messages[3]!.sentAt)
check('Delta ancré sur l’empreinte', delta.anchored)
check(
  'Delta — 3 messages restants',
  delta.messages.length === 3,
  String(delta.messages.length),
)

// Même minute que l'ancre : un filtrage par date seule les perdrait.
const sameMinute = incrementalDelta(
  a.messages,
  messageFingerprint(a.messages[2]!),
  a.messages[2]!.sentAt,
)
check(
  'Messages de la même minute conservés',
  sameMinute.messages.length === 4 && sameMinute.messages[0]!.isMedia,
  String(sameMinute.messages.length),
)

const noAnchor = incrementalDelta(a.messages, 'empreinte-inconnue', a.messages[2]!.sentAt)
check('Repli sur la date si l’ancre est introuvable', !noAnchor.anchored)

const first = incrementalDelta(a.messages, null, null)
check('Premier import — tout est retenu', first.messages.length === 7)

// ------------------------------------------------------------- Transcription

const transcript = toTranscript(a.messages)
check('Transcript — notices système exclues', !transcript.includes('chiffrés de bout'))
check('Transcript — médias exclus', !transcript.includes('Médias omis'))
check('Transcript — contenu utile conservé', transcript.includes('signature du webhook'))

const stats = transcriptStats(a.messages, transcript)
check(
  'Statistiques — 4 messages utiles sur 7',
  stats.total === 7 && stats.kept === 4,
  `${stats.kept}/${stats.total}`,
)
const transcriptLines = transcript.split('\n')
check(
  'Transcript — un message par ligne malgré les retours internes',
  transcriptLines.length === 4,
  String(transcriptLines.length),
)

check('Estimation de tokens non nulle', stats.estimatedTokens > 0, `~${stats.estimatedTokens} tokens`)

// -------------------------------------------------- Périmètre d'analyse

const spread = parseWhatsappExport(
  [
    '20/08/2026, 09:00 - Awa: message très ancien',
    '25/08/2026, 09:00 - Awa: message de la semaine',
    '27/08/2026, 08:00 - Awa: avant-hier',
    '27/08/2026, 18:00 - Yao: encore avant-hier',
    '28/08/2026, 09:00 - Awa: dernier jour, premier message',
    '28/08/2026, 17:45 - Yao: dernier jour, dernier message',
  ].join('\n'),
)
const spreadTranscript = toTranscript(spread.messages)

const lastDay = limitTranscriptToDays(spreadTranscript, SCOPE_DAYS.LAST_DAY)
check(
  'Périmètre « dernier jour » — 2 messages',
  lastDay.split('\n').length === 2,
  String(lastDay.split('\n').length),
)
check(
  'Périmètre « dernier jour » — rien de la veille',
  !lastDay.includes('avant-hier'),
)

const lastWeek = limitTranscriptToDays(spreadTranscript, SCOPE_DAYS.LAST_WEEK)
check(
  'Périmètre « 7 jours » — 5 messages',
  lastWeek.split('\n').length === 5,
  String(lastWeek.split('\n').length),
)
check(
  'Périmètre « 7 jours » — le message du 20 est exclu',
  !lastWeek.includes('très ancien'),
)

check(
  'Périmètre « tout » — transcript inchangé',
  limitTranscriptToDays(spreadTranscript, SCOPE_DAYS.ALL) === spreadTranscript,
)

check(
  'Le périmètre réduit bien le volume envoyé',
  lastDay.length < spreadTranscript.length,
  `${Math.ceil(lastDay.length / 3.5)} tokens contre ${Math.ceil(spreadTranscript.length / 3.5)}`,
)

check(
  'Un export ancien rend quand même sa dernière journée',
  limitTranscriptToDays(
    toTranscript(parseWhatsappExport('01/01/2020, 09:00 - Awa: vieux').messages),
    1,
  ).includes('vieux'),
)

// ------------------------------------------------------------- Cas dégradés

const garbage = parseWhatsappExport('ceci n’est pas un export\nune autre ligne')
check(
  'Fichier non reconnu — aucun message, lignes comptées',
  garbage.messages.length === 0 && garbage.skipped === 2,
  `${garbage.skipped} lignes ignorées`,
)
check('Fichier vide sans exception', parseWhatsappExport('').messages.length === 0)

if (failures > 0) {
  console.error(`\n${failures} vérification(s) en échec.`)
  process.exit(1)
}
console.log('\nParseur conforme.')
