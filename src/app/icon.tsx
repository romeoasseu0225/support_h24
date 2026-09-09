import { ImageResponse } from 'next/og'

/**
 * Icône d'onglet : la marque H24 de l'application.
 *
 * Elle remplace le favicon livré avec le squelette Next, qui n'avait aucun
 * rapport avec le produit et restait le seul endroit où l'ancienne identité
 * subsistait.
 *
 * Générée plutôt que déposée en fichier, pour une raison simple : le carré
 * vert et le blanc du texte reprennent la même couleur de marque que la barre
 * latérale. Un `.ico` figé aurait divergé au premier changement de teinte,
 * sans que personne ne pense à le régénérer.
 */

export const size = { width: 32, height: 32 }
export const contentType = 'image/png'

/** Reprise de `--color-primary` : la pastille de la barre latérale. */
const VERT = '#2e6f52'

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: VERT,
          // `rounded-lg` de la pastille : 8 px, à l'identique.
          borderRadius: 8,
          color: '#ffffff',
          // Assez gros pour rester lisible une fois réduit à 16 px par
          // l'onglet, assez mesuré pour que les trois caractères respirent :
          // à 13 px ils venaient toucher les bords du carré.
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: -0.5,
        }}
      >
        H24
      </div>
    ),
    size,
  )
}
