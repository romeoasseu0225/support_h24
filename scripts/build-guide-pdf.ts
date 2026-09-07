/**
 * Fabrique le PDF de formation.
 *
 * Le contenu vient du même module que l'écran interactif : deux rédactions
 * séparées auraient divergé dès la première correction, et c'est le PDF —
 * distribué, imprimé — qui aurait survécu à l'erreur.
 *
 * La conversion passe par Chrome en mode sans interface, déjà présent sur les
 * postes. Aucune dépendance PDF n'est installée pour autant : une page HTML
 * dessinée pour l'impression et `--print-to-pdf` suffisent.
 *
 * Usage : npm run guide:pdf [chemin de sortie]
 */
import 'dotenv/config'

import { execFile } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { promisify } from 'node:util'

import {
  AUDIENCE_LABELS,
  GUIDE_SUBTITLE,
  GUIDE_TITLE,
  GUIDE_VERSION,
  guideFor,
  minutesOf,
  sectionsOf,
  type Block,
  type Part,
} from '../src/lib/guide/content'

const run = promisify(execFile)

/**
 * Deux variantes, et deux noms de fichier distincts.
 *
 * Par défaut le PDF est la version distribuable : les sections réservées au
 * super administrateur en sont retirées, comme à l'écran. `--complet` produit
 * la version intégrale — sous un autre nom, pour qu'elle ne puisse pas écraser
 * silencieusement celle qu'on remet à une équipe.
 */
const COMPLETE = process.argv.includes('--complet')

// ------------------------------------------------------------------ Chrome

/** Emplacements usuels de Chrome, puis Edge, qui partage le même moteur. */
const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter((path): path is string => Boolean(path))

function findChrome(): string | null {
  return CANDIDATES.find((path) => existsSync(path)) ?? null
}

// ----------------------------------------------------------------- Balisage

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Même balisage léger que l'écran : `**gras**` et `` `code` ``. */
function inline(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
}

function renderBlock(block: Block): string {
  switch (block.k) {
    case 'p':
      return `<p>${inline(block.text)}</p>`

    case 'ul':
      return `<ul>${block.items.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`

    case 'ol':
      return `<ol>${block.items.map((item) => `<li>${inline(item)}</li>`).join('')}</ol>`

    case 'steps':
      return `<ol class="steps">${block.items
        .map(
          (step) =>
            `<li><span class="step-t">${inline(step.t)}</span><span class="step-d">${inline(step.d)}</span></li>`,
        )
        .join('')}</ol>`

    case 'note':
      return `<aside class="note note-${block.tone}">
        <p class="note-title">${escapeHtml(block.title)}</p>
        <p>${inline(block.text)}</p>
      </aside>`

    case 'table':
      return `<figure class="tablewrap">
        <table>
          <thead><tr>${block.head.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead>
          <tbody>${block.rows
            .map(
              (row) =>
                `<tr>${row.map((cell, index) => `<td${index === 0 ? ' class="first"' : ''}>${inline(cell)}</td>`).join('')}</tr>`,
            )
            .join('')}</tbody>
        </table>
        ${block.caption ? `<figcaption>${inline(block.caption)}</figcaption>` : ''}
      </figure>`

    case 'code':
      return `<figure class="codewrap">
        ${block.caption ? `<figcaption>${escapeHtml(block.caption)}</figcaption>` : ''}
        <pre><code>${escapeHtml(block.lines.join('\n'))}</code></pre>
      </figure>`

    case 'toggle':
      // Sur papier, rien ne se déplie : le repli devient un encadré titré.
      return `<div class="folded">
        <p class="folded-title">${inline(block.summary)}</p>
        ${block.blocks.map(renderBlock).join('')}
      </div>`

    case 'check':
      return `<div class="checklist">
        <p class="checklist-title">${escapeHtml(block.title)}</p>
        <ul>${block.items
          .map((item) => `<li><span class="box"></span>${inline(item)}</li>`)
          .join('')}</ul>
      </div>`
  }
}

// -------------------------------------------------------------------- Style

const STYLE = `
  @page { size: A4; margin: 18mm 16mm 20mm; }

  :root {
    --ink: #101828;
    --muted: #475467;
    --faint: #98a2b3;
    --border: #e4e7ec;
    --primary: #2e6f52;
    --primary-soft: #e8f2ec;
    --warn: #b45309;
    --warn-soft: #fef3c7;
    --danger: #b42318;
    --danger-soft: #fee4e2;
    --success: #12713f;
    --success-soft: #d9f2e3;
  }

  * { box-sizing: border-box; }

  body {
    margin: 0;
    font-family: 'Segoe UI', -apple-system, Roboto, Helvetica, Arial, sans-serif;
    font-size: 10.5pt;
    line-height: 1.55;
    color: var(--muted);
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  strong { color: var(--ink); font-weight: 600; }

  code {
    font-family: Consolas, 'SF Mono', Menlo, monospace;
    font-size: 0.88em;
    background: #f4f5f7;
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 0 3px;
    color: var(--ink);
  }

  /* ------------------------------------------------------- Page de garde */

  .cover {
    height: 247mm;
    display: flex;
    flex-direction: column;
    justify-content: center;
    page-break-after: always;
  }

  .cover .mark {
    width: 44px; height: 44px;
    border-radius: 10px;
    background: var(--primary);
    color: #fff;
    font-weight: 700;
    font-size: 13pt;
    display: flex; align-items: center; justify-content: center;
    letter-spacing: -0.02em;
  }

  .cover h1 {
    margin: 22px 0 6px;
    font-size: 30pt;
    line-height: 1.1;
    letter-spacing: -0.02em;
    color: var(--ink);
    font-weight: 700;
  }

  .cover .sub { font-size: 13pt; color: var(--muted); margin: 0 0 30px; }

  .cover .meta {
    border-top: 1px solid var(--border);
    padding-top: 14px;
    font-size: 9.5pt;
    color: var(--faint);
  }

  .cover ol {
    margin: 0 0 30px;
    padding: 0;
    list-style: none;
    counter-reset: part;
  }

  .cover ol li {
    counter-increment: part;
    padding: 9px 0 9px 26px;
    border-top: 1px solid var(--border);
    position: relative;
  }

  .cover ol li::before {
    content: counter(part) '.';
    position: absolute;
    left: 0;
    color: var(--primary);
    font-weight: 700;
  }

  .cover ol .t { color: var(--ink); font-weight: 600; }
  .cover ol .g { display: block; font-size: 9.5pt; color: var(--muted); }

  /* ------------------------------------------------------------- Parties */

  .part {
    page-break-before: always;
    border-left: 3px solid var(--primary);
    padding-left: 12px;
    margin: 0 0 22px;
  }

  .part h2 {
    margin: 0;
    font-size: 11pt;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--primary);
  }

  .part p { margin: 4px 0 0; font-size: 10pt; }

  /* ------------------------------------------------------------ Sections */

  section { margin: 0 0 26px; page-break-inside: auto; }

  section h3 {
    margin: 0 0 3px;
    font-size: 15pt;
    color: var(--ink);
    letter-spacing: -0.01em;
    page-break-after: avoid;
  }

  .lead { margin: 0 0 12px; font-style: italic; color: var(--muted); }

  .tags { margin: 0 0 6px; font-size: 8.5pt; color: var(--faint); }

  .tag {
    display: inline-block;
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 0 5px;
    margin-right: 6px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    font-weight: 600;
  }

  p { margin: 0 0 9px; }

  ul, ol { margin: 0 0 10px; padding-left: 20px; }
  li { margin: 0 0 4px; }

  ol.steps { list-style: decimal; }
  ol.steps .step-t { display: block; color: var(--ink); font-weight: 600; }
  ol.steps .step-d { display: block; }

  /* ------------------------------------------------------------ Encadrés */

  .note {
    border: 1px solid var(--border);
    border-left-width: 3px;
    border-radius: 5px;
    padding: 9px 12px;
    margin: 0 0 11px;
    page-break-inside: avoid;
  }

  .note p { margin: 0; }
  .note-title { font-weight: 700; margin-bottom: 2px !important; }

  .note-info { border-left-color: var(--primary); background: var(--primary-soft); }
  .note-info .note-title { color: var(--primary); }
  .note-success { border-left-color: var(--success); background: var(--success-soft); }
  .note-success .note-title { color: var(--success); }
  .note-warn { border-left-color: var(--warn); background: var(--warn-soft); }
  .note-warn .note-title { color: var(--warn); }
  .note-danger { border-left-color: var(--danger); background: var(--danger-soft); }
  .note-danger .note-title { color: var(--danger); }

  .folded {
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 10px 12px 4px;
    margin: 0 0 11px;
    background: #fbfcfd;
  }

  .folded-title {
    font-weight: 600;
    color: var(--ink);
    margin-bottom: 7px !important;
  }

  /* -------------------------------------------------------------- Tables */

  .tablewrap { margin: 0 0 12px; page-break-inside: avoid; }

  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }

  th {
    text-align: left;
    font-size: 8pt;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--faint);
    border-bottom: 1.5px solid #d0d5dd;
    padding: 0 8px 4px 0;
  }

  td {
    border-bottom: 1px solid var(--border);
    padding: 5px 8px 5px 0;
    vertical-align: top;
  }

  td.first { color: var(--ink); font-weight: 600; }

  figcaption { font-size: 8.5pt; color: var(--faint); margin-top: 4px; }

  /* ---------------------------------------------------------------- Code */

  .codewrap { margin: 0 0 12px; page-break-inside: avoid; }
  .codewrap figcaption { margin: 0 0 4px; font-weight: 600; color: var(--muted); }

  pre {
    margin: 0;
    background: var(--ink);
    color: #f2f4f7;
    border-radius: 5px;
    padding: 9px 12px;
    font-size: 9pt;
    line-height: 1.5;
    overflow: hidden;
    white-space: pre-wrap;
  }

  pre code { background: none; border: none; color: inherit; padding: 0; }

  /* ------------------------------------------------------------ Cases */

  .checklist {
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 10px 12px;
    margin: 0 0 11px;
    page-break-inside: avoid;
  }

  .checklist-title { font-weight: 600; color: var(--ink); margin-bottom: 6px !important; }
  .checklist ul { list-style: none; padding: 0; margin: 0; }
  .checklist li { position: relative; padding-left: 20px; }

  .checklist .box {
    position: absolute;
    left: 0; top: 3px;
    width: 11px; height: 11px;
    border: 1.5px solid #d0d5dd;
    border-radius: 2.5px;
  }
`

// ------------------------------------------------------------------- Page

function buildHtml(guide: Part[]): string {
  const sections = sectionsOf(guide)

  const cover = `
    <div class="cover">
      <div class="mark">H24</div>
      <h1>${escapeHtml(GUIDE_TITLE)}</h1>
      <p class="sub">${escapeHtml(GUIDE_SUBTITLE)}</p>
      <ol>
        ${guide
          .map(
            (part) =>
              `<li><span class="t">${escapeHtml(part.title)}</span><span class="g">${escapeHtml(part.goal)}</span></li>`,
          )
          .join('')}
      </ol>
      <p class="meta">
        ${sections.length} sections · ${minutesOf(guide)} minutes de lecture · ${escapeHtml(GUIDE_VERSION)}<br />
        ${
          COMPLETE
            ? '<strong>Version intégrale</strong> — contient les sections réservées au super administrateur. Ne pas diffuser.<br />'
            : ''
        }
        Document généré le ${new Date().toLocaleDateString('fr-FR', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })} — il reflète l’application au jour de sa génération.
      </p>
    </div>`

  const body = guide.map(
    (part) => `
    <div class="part">
      <h2>${escapeHtml(part.title)}</h2>
      <p>${escapeHtml(part.goal)}</p>
    </div>
    ${part.sections
      .map(
        (section) => `
      <section>
        <p class="tags">
          <span class="tag">${escapeHtml(AUDIENCE_LABELS[section.audience])}</span>
          ${section.minutes} min de lecture
        </p>
        <h3>${escapeHtml(section.title)}</h3>
        <p class="lead">${escapeHtml(section.lead)}</p>
        ${section.blocks.map(renderBlock).join('')}
      </section>`,
      )
      .join('')}`,
  ).join('')

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(GUIDE_TITLE)}</title>
<style>${STYLE}</style>
</head>
<body>${cover}${body}</body>
</html>`
}

// ------------------------------------------------------------------- Sortie

async function main() {
  const guide = guideFor(COMPLETE)
  const sections = sectionsOf(guide)

  // Le premier argument qui n'est pas un drapeau sert de destination.
  const given = process.argv.slice(2).find((arg) => !arg.startsWith('--'))
  const target = resolve(
    given ??
      (COMPLETE
        ? 'public/guide-supporth24-complet.pdf'
        : 'public/guide-supporth24.pdf'),
  )
  const htmlPath = target.replace(/\.pdf$/i, '.html')

  console.log(
    COMPLETE
      ? 'Version INTÉGRALE — sections réservées incluses, à ne pas diffuser.'
      : 'Version distribuable — sections réservées au super administrateur exclues.',
  )

  await mkdir(dirname(target), { recursive: true })
  await writeFile(htmlPath, buildHtml(guide), 'utf8')
  console.log(`Page intermédiaire écrite : ${htmlPath}`)

  const chrome = findChrome()
  if (!chrome) {
    console.error(
      '\nChrome introuvable. Renseignez CHROME_PATH, ou ouvrez la page ci-dessus\n' +
        'et imprimez-la en PDF (Ctrl+P) — la mise en page A4 est déjà prête.',
    )
    process.exit(1)
  }

  console.log(`Conversion via ${chrome}…`)

  const flags = [
    '--headless',
    '--disable-gpu',
    // L'en-tête par défaut imprime l'URL du fichier temporaire en pied de page.
    '--no-pdf-header-footer',
  ]

  // Dans un conteneur d'intégration continue, Chromium tourne sous root et
  // refuse de démarrer avec son bac à sable : « Running as root without
  // --no-sandbox is not supported ». On ne le désactive que là, et la page
  // convertie est un fichier local que nous venons d'écrire nous-mêmes.
  if (process.env.CI) {
    flags.push('--no-sandbox', '--disable-dev-shm-usage')
  }

  await run(chrome, [
    ...flags,
    `--print-to-pdf=${target}`,
    `file:///${htmlPath.replace(/\\/g, '/')}`,
  ])

  const { statSync } = await import('node:fs')
  const size = statSync(target).size

  console.log(
    `\nPDF écrit : ${target}\n${(size / 1024).toFixed(0)} Ko · ` +
      `${sections.length} sections · ${minutesOf(guide)} minutes de lecture.`,
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
