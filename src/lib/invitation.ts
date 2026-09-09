import 'server-only'

import { sendEmailTo } from './channels/email'
import { buildInvitation, type Invitation } from './invitation-message'

/**
 * Envoi du courriel d'accès.
 *
 * La COMPOSITION du message vit dans `invitation-message.ts`, qui n'importe
 * rien du serveur : c'est une règle pure, et elle doit pouvoir être relue par
 * un script — `check:invitation` la vérifie sans serveur SMTP ni boîte de
 * réception. Ce module-ci ne garde que ce qui touche vraiment au réseau.
 */
export async function sendInvitation(
  invitation: Invitation,
): Promise<{ sent: boolean; error?: string }> {
  return sendEmailTo(invitation.email, buildInvitation(invitation))
}
