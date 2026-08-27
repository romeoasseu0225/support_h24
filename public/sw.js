/*
 * Service worker de SupportH24 — uniquement les notifications push.
 * Il ne met rien en cache : l'application est entièrement rendue côté serveur
 * et un cache mal maîtrisé y ferait plus de dégâts qu'il n'apporterait.
 */

self.addEventListener('install', () => {
  // Prend la main sans attendre la fermeture des onglets existants.
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { title: 'SupportH24', body: event.data ? event.data.text() : '' }
  }

  const title = payload.title || 'SupportH24'

  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: '/icon-192.png',
      badge: '/badge-72.png',
      // Le tag regroupe les notifications de même nature : dix relances
      // n'encombrent pas le centre de notifications avec dix entrées.
      tag: payload.tag || 'supporth24',
      renotify: true,
      data: { url: payload.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data && event.notification.data.url) || '/'

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // Réutiliser un onglet déjà ouvert plutôt que d'en empiler un nouveau
        // à chaque notification.
        for (const client of clientList) {
          if ('focus' in client) {
            client.navigate(target)
            return client.focus()
          }
        }
        return self.clients.openWindow(target)
      }),
  )
})
