/**
 * Décide si les cookies de session portent le drapeau `Secure`.
 *
 * Le critère est le protocole RÉELLEMENT servi, et non le mode de compilation.
 * La distinction n'est pas théorique : une installation en production derrière
 * un proxy inverse en HTTP simple — adresse IP, pas de certificat — recevait un
 * cookie `Secure` que le navigateur refuse d'enregistrer. La connexion
 * réussissait côté serveur, le cookie était jeté, et chaque page suivante
 * renvoyait vers l'écran de connexion. Une boucle sans message d'erreur.
 *
 * Le défaut restait invisible en développement : les navigateurs considèrent
 * `http://localhost` comme une origine sûre et y acceptent les cookies
 * `Secure`. Sur une adresse IP, ils ne le font pas.
 *
 * `APP_URL` porte l'URL publique de l'installation : c'est la seule valeur qui
 * sache s'il y a du TLS ou non.
 *
 * Ce module est volontairement séparé de `auth.ts`, qui est réservé au serveur :
 * la décision est une règle pure, et elle doit pouvoir être vérifiée par un
 * script.
 */
export function secureCookies(
  appUrl: string | undefined,
  nodeEnv: string | undefined,
): boolean {
  if (appUrl) {
    try {
      return new URL(appUrl).protocol === 'https:'
    } catch {
      // APP_URL mal formée : on ne devine pas, on retombe sur le mode de
      // compilation, qui était le comportement précédent.
    }
  }

  return nodeEnv === 'production'
}
