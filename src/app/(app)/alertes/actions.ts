'use server'

import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { runProactiveScan } from '@/lib/proactive'
import { aiAvailable, costUsd, formatCost } from '@/lib/ai/client'
import {
  draftProactiveMessage,
  type ProactiveDraft,
} from '@/lib/ai/draft-proactive-message'
import type { AnomalyKind, Severity } from '@/lib/bpay/detectors'

export type AlertState = {
  error?: string
  success?: string
  draft?: ProactiveDraft
  cost?: string
}

export async function scanNow(): Promise<AlertState> {
  await requireUser()

  try {
    const result = await runProactiveScan()
    if (result.skipped) {
      return {
        error:
          "BPAY_DB_NAME n'est pas renseignée — la détection proactive est désactivée.",
      }
    }
    return {
      success: `${result.detected} anomalie(s) sur la journée : ${result.created} nouvelle(s), ${result.updated} actualisée(s).`,
    }
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? `Analyse impossible : ${error.message}`
          : 'Analyse impossible.',
    }
  }
}

/**
 * La rédaction n'est jamais automatique : elle coûte un appel modèle par
 * alerte, et le message part sous la responsabilité d'un humain.
 */
export async function draftMessage(alertId: string): Promise<AlertState> {
  await requireUser()

  if (!aiAvailable()) {
    return {
      error:
        "ANTHROPIC_API_KEY n'est pas renseignée — la rédaction automatique est indisponible.",
    }
  }

  const alert = await db.proactiveAlert.findUnique({
    where: { id: alertId },
    select: {
      kind: true,
      severity: true,
      title: true,
      merchantName: true,
      facts: true,
      client: { select: { name: true, stage: true } },
    },
  })
  if (!alert) return { error: 'Alerte introuvable.' }

  try {
    const { draft, usage } = await draftProactiveMessage({
      kind: alert.kind as AnomalyKind,
      severity: alert.severity as Severity,
      title: alert.title,
      merchantName: alert.merchantName,
      facts: alert.facts as Record<string, string | number>,
      clientName: alert.client?.name,
      clientStage: alert.client?.stage,
    })

    await db.proactiveAlert.update({
      where: { id: alertId },
      data: { draftMessage: draft.clientMessage },
    })

    revalidatePath('/alertes')
    return { draft, cost: formatCost(costUsd(usage)) }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Échec de la rédaction.',
    }
  }
}

/**
 * Enregistre l'envoi comme un contact réel : c'est le seul moyen de fermer
 * les relances, et une prise de contact proactive en est une.
 */
export async function markAlertSent(alertId: string): Promise<AlertState> {
  const user = await requireUser()

  const alert = await db.proactiveAlert.findUnique({
    where: { id: alertId },
    select: {
      clientId: true,
      title: true,
      draftMessage: true,
      merchantName: true,
    },
  })
  if (!alert) return { error: 'Alerte introuvable.' }

  await db.proactiveAlert.update({
    where: { id: alertId },
    data: { status: 'MESSAGE_SENT', sentAt: new Date(), handledById: user.id },
  })

  if (alert.clientId) {
    const now = new Date()
    const contact = await db.contact.create({
      data: {
        clientId: alert.clientId,
        userId: user.id,
        channel: 'WHATSAPP',
        occurredAt: now,
        summary: `Prise de contact proactive — ${alert.title}`,
        source: 'MANUAL',
      },
      select: { id: true },
    })

    await db.client.update({
      where: { id: alert.clientId },
      data: { lastContactAt: now },
    })

    await db.followUpTask.updateMany({
      where: {
        clientId: alert.clientId,
        status: { in: ['OPEN', 'ESCALATED'] },
      },
      data: {
        status: 'DONE',
        completedAt: now,
        closedByContactId: contact.id,
      },
    })
  }

  revalidatePath('/', 'layout')
  return {
    success: alert.clientId
      ? 'Alerte close et contact enregistré sur le dossier.'
      : 'Alerte close. Rattachez le compte marchand à un dossier pour enregistrer le contact automatiquement.',
  }
}

export async function dismissAlert(alertId: string): Promise<AlertState> {
  const user = await requireUser()

  await db.proactiveAlert.update({
    where: { id: alertId },
    data: { status: 'DISMISSED', handledById: user.id },
  })

  revalidatePath('/alertes')
  return { success: 'Alerte écartée.' }
}

/** Rattache un compte marchand de bpay_bd à un dossier de suivi. */
export async function linkMerchant(
  merchantId: number,
  clientId: string,
  label?: string,
): Promise<AlertState> {
  await requireUser()

  if (!clientId) {
    await db.clientMerchant.deleteMany({ where: { merchantId } })
    revalidatePath('/alertes')
    return { success: 'Rattachement retiré.' }
  }

  await db.clientMerchant.upsert({
    where: { merchantId },
    update: { clientId, label },
    create: { merchantId, clientId, label },
  })

  // Les alertes du jour déjà enregistrées héritent du rattachement.
  await db.proactiveAlert.updateMany({
    where: { merchantId, clientId: null },
    data: { clientId },
  })

  revalidatePath('/alertes')
  return { success: 'Compte marchand rattaché au dossier.' }
}
