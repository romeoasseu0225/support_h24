'use client'

import { useEffect, useState, useTransition } from 'react'
import {
  AlertCircle,
  Bell,
  BellOff,
  Check,
  LoaderCircle,
  Send,
} from 'lucide-react'
import { Button, Card, CardHeader } from '@/components/ui'
import {
  getPushStatus,
  sendTestPush,
  subscribePush,
  unsubscribePush,
  type PushState,
} from './push-actions'

/**
 * Le navigateur attend la clé VAPID en octets, pas en base64url. On alloue un
 * ArrayBuffer explicite : le type attendu par l'API exclut les tampons
 * partagés, ce qu'un Uint8Array.from ne garantit pas.
 */
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(normalized)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  return bytes
}

type Support = 'checking' | 'unsupported' | 'ready'

export function PushToggle() {
  const [support, setSupport] = useState<Support>('checking')
  const [subscribed, setSubscribed] = useState(false)
  const [available, setAvailable] = useState(false)
  const [publicKey, setPublicKey] = useState<string | null>(null)
  const [devices, setDevices] = useState(0)
  const [state, setState] = useState<PushState>({})
  const [pending, start] = useTransition()

  useEffect(() => {
    async function init() {
      if (
        typeof window === 'undefined' ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window)
      ) {
        setSupport('unsupported')
        return
      }

      const status = await getPushStatus()
      setAvailable(status.available)
      setPublicKey(status.publicKey)
      setDevices(status.devices)

      const registration = await navigator.serviceWorker.getRegistration()
      const existing = await registration?.pushManager.getSubscription()
      setSubscribed(Boolean(existing))
      setSupport('ready')
    }

    init().catch(() => setSupport('unsupported'))
  }, [])

  async function enable() {
    setState({})

    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      setState({
        error:
          permission === 'denied'
            ? 'Notifications refusées. Réautorisez ce site dans les réglages du navigateur.'
            : 'Autorisation non accordée.',
      })
      return
    }

    const registration = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready

    const subscription = await registration.pushManager.subscribe({
      // Obligatoire sur Chrome : toute notification doit être visible.
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey!),
    })

    const json = subscription.toJSON() as {
      endpoint: string
      keys: { p256dh: string; auth: string }
    }

    const result = await subscribePush({
      endpoint: json.endpoint,
      keys: json.keys,
    })
    setState(result)
    if (result.success) {
      setSubscribed(true)
      setDevices((count) => count + 1)
    }
  }

  async function disable() {
    setState({})
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager.getSubscription()
    if (!subscription) {
      setSubscribed(false)
      return
    }

    const endpoint = subscription.endpoint
    await subscription.unsubscribe()
    const result = await unsubscribePush(endpoint)
    setState(result)
    setSubscribed(false)
    setDevices((count) => Math.max(0, count - 1))
  }

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Bell className="size-4" />
            Notifications sur cet appareil
          </span>
        }
        description="Relances, escalades et anomalies de transactions, poussées par le navigateur même onglet fermé."
      />

      <div className="space-y-4 px-5 py-5">
        {support === 'checking' ? (
          <p className="text-sm text-muted">Vérification du navigateur…</p>
        ) : support === 'unsupported' ? (
          <p className="flex items-start gap-2 rounded-lg bg-subtle px-3 py-2 text-sm text-muted">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            Ce navigateur ne prend pas en charge les notifications push. Sur
            iPhone, il faut d’abord ajouter le site à l’écran d’accueil.
          </p>
        ) : !available ? (
          <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            Les clés VAPID ne sont pas configurées sur le serveur. Un
            administrateur doit lancer <code>npm run push:keys</code> et
            renseigner le <code>.env</code>.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted">
              {subscribed
                ? 'Cet appareil est abonné.'
                : "Cet appareil n'est pas abonné."}
              {devices > 0
                ? ` ${devices} appareil${devices > 1 ? 's' : ''} abonné${devices > 1 ? 's' : ''} au total sur votre compte.`
                : ''}
            </p>

            <p className="text-xs text-muted">
              Les notifications ne partent que depuis un site en HTTPS, ou en
              local sur <code>localhost</code>.
            </p>
          </>
        )}

        {state.error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.error}
          </p>
        ) : null}

        {state.success ? (
          <p
            role="status"
            className="flex items-start gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success"
          >
            <Check className="mt-0.5 size-4 shrink-0" />
            {state.success}
          </p>
        ) : null}

        {support === 'ready' && available ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            {subscribed ? (
              <>
                <Button
                  variant="secondary"
                  disabled={pending}
                  onClick={() =>
                    start(async () => setState(await sendTestPush()))
                  }
                >
                  {pending ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  Envoyer un test
                </Button>
                <Button variant="ghost" onClick={disable}>
                  <BellOff className="size-4" />
                  Désactiver
                </Button>
              </>
            ) : (
              <Button onClick={enable}>
                <Bell className="size-4" />
                Activer les notifications
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </Card>
  )
}
