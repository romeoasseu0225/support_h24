import type { NextConfig } from 'next'

/**
 * Origines autorisées à déclencher une Server Action.
 *
 * Next compare l'en-tête `Origin` du navigateur au `Host` — ou au
 * `X-Forwarded-Host` quand la requête passe par un proxy — et refuse l'action
 * si les deux diffèrent. C'est une protection CSRF, et elle est bienvenue.
 *
 * Derrière un proxy inverse qui écoute sur un port non standard, les deux
 * valeurs divergent pourtant sans qu'aucune attaque soit en cause :
 *
 *   origin           = 158.158.16.228:81   le navigateur, avec le port
 *   x-forwarded-host = 158.158.16.228      le proxy, qui l'a retiré
 *
 * Toutes les Server Actions sont alors refusées — connexion comprise, donc
 * l'application devient inutilisable. La liste ci-dessous rétablit la
 * confiance pour la seule origine publique de l'installation.
 *
 * Elle est dérivée d'`APP_URL` plutôt qu'écrite en dur : cette variable porte
 * déjà l'URL publique, et le dépôt ne doit pas connaître l'adresse d'un
 * serveur en particulier. `SERVER_ACTIONS_ORIGINS` reste disponible pour les
 * cas à plusieurs origines (nom de domaine et adresse IP, par exemple).
 *
 * La correction propre est côté proxy — nginx : `proxy_set_header
 * X-Forwarded-Host $http_host;`, qui conserve le port, là où `$host` le
 * supprime. Les deux se cumulent sans dommage.
 */
function serverActionOrigins(): string[] {
  const origins = new Set<string>()

  const appUrl = process.env.APP_URL
  if (appUrl) {
    try {
      // `host` conserve le port ; `hostname` le retirerait, ce qui reproduirait
      // exactement le défaut qu'on corrige.
      origins.add(new URL(appUrl).host)
    } catch {
      // APP_URL mal formée : on n'ajoute rien plutôt que d'élargir au hasard.
    }
  }

  for (const extra of (process.env.SERVER_ACTIONS_ORIGINS ?? '').split(',')) {
    const value = extra.trim()
    if (value) origins.add(value)
  }

  return [...origins]
}

const origins = serverActionOrigins()

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Un export WhatsApp de plusieurs mois dépasse largement la limite de 1 Mo
      // par défaut. 12 Mo couvre un groupe très actif sur un an.
      bodySizeLimit: '12mb',
      // Omis quand la liste est vide : en développement, `Origin` et `Host`
      // concordent déjà et il n'y a rien à autoriser.
      ...(origins.length > 0 ? { allowedOrigins: origins } : {}),
    },
  },
}

export default nextConfig
