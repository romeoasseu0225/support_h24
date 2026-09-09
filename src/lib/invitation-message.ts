/**
 * Composition du message d'accès.
 *
 * Envoyé à une personne dont le compte vient d'être créé, ou dont le mot de
 * passe vient d'être réinitialisé.
 *
 * Il porte l'identifiant, le mot de passe provisoire et l'adresse de
 * connexion — ce que Trello ou Notion envoient dans le même cas. Sans ce
 * message, l'administrateur devait recopier le mot de passe à la main et le
 * transmettre par un canal de son choix, souvent une messagerie instantanée où
 * il reste indéfiniment.
 *
 * Le mot de passe voyage en clair dans le courriel : c'est inévitable pour un
 * accès initial, et c'est pourquoi il est PROVISOIRE. Le message le dit, et
 * l'application demande d'en changer.
 */

export type Invitation = {
  email: string
  name: string
  password: string
  /** Renseigné pour une réinitialisation, absent pour une création. */
  reset?: boolean
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * L'URL publique sert de lien de connexion. Sans `APP_URL`, le message partirait
 * avec un lien vers `localhost`, inutilisable par le destinataire : mieux vaut
 * alors n'afficher aucun lien que d'en donner un faux.
 */
function loginUrl(): string | null {
  const base = process.env.APP_URL
  if (!base) return null
  try {
    return new URL('/login', base).toString()
  } catch {
    return null
  }
}

function renderText(invitation: Invitation, url: string | null): string {
  return [
    `Bonjour ${invitation.name},`,
    '',
    invitation.reset
      ? 'Votre mot de passe SupportH24 a été réinitialisé.'
      : 'Un compte SupportH24 a été créé pour vous.',
    '',
    `Identifiant       : ${invitation.email}`,
    `Mot de passe      : ${invitation.password}`,
    ...(url ? ['', `Connexion : ${url}`] : []),
    '',
    'Ce mot de passe est provisoire. Changez-le après votre première connexion,',
    'depuis « Mon compte ». Le changement fermera toutes les autres sessions.',
    '',
    'SupportH24 — suivi des intégrations clients et partenaires BPay.',
  ].join('\n')
}

function renderHtml(invitation: Invitation, url: string | null): string {
  // Styles en ligne et tableau, comme pour les alertes : les clients de
  // messagerie ignorent les feuilles externes et une bonne part du CSS moderne.
  return `<!doctype html>
<html lang="fr"><body style="margin:0;padding:24px;background:#f6f7f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#101828">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e4e7ec;border-radius:12px">
    <tr><td style="padding:24px">
      <p style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#667085">SupportH24</p>
      <h1 style="margin:0 0 12px;font-size:18px;line-height:1.35">${
        invitation.reset ? 'Votre mot de passe a été réinitialisé' : 'Votre accès à SupportH24'
      }</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475467">
        Bonjour ${escapeHtml(invitation.name)}, ${
          invitation.reset
            ? 'un administrateur a réinitialisé votre mot de passe.'
            : 'un compte vient d’être créé pour vous.'
        } Voici vos accès.
      </p>

      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border:1px solid #e4e7ec;border-radius:8px;background:#f9fafb">
        <tr>
          <td style="padding:12px 16px;font-size:13px;color:#667085;width:130px">Identifiant</td>
          <td style="padding:12px 16px;font-size:14px;color:#101828;font-weight:500">${escapeHtml(invitation.email)}</td>
        </tr>
        <tr>
          <td style="padding:12px 16px;font-size:13px;color:#667085;border-top:1px solid #e4e7ec">Mot de passe</td>
          <td style="padding:12px 16px;border-top:1px solid #e4e7ec">
            <code style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px;font-weight:600;letter-spacing:.02em;color:#101828">${escapeHtml(invitation.password)}</code>
          </td>
        </tr>
      </table>

      ${
        url
          ? `<p style="margin:24px 0 0">
        <a href="${url}" style="display:inline-block;padding:10px 18px;background:#2e6f52;color:#fff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:500">Se connecter</a>
      </p>`
          : ''
      }

      <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#667085">
        Ce mot de passe est <strong>provisoire</strong>. Changez-le après votre première
        connexion depuis « Mon compte » — le changement fermera toutes les autres sessions.
      </p>
    </td></tr>
  </table>
  <p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#98a2b3;text-align:center">
    Message automatique de SupportH24. Si vous n’attendiez pas cet accès, prévenez votre administrateur.
  </p>
</body></html>`
}

/**
 * Compose le message sans l'envoyer.
 *
 * Séparé de l'envoi pour être vérifiable : contrôler la mise en forme d'un
 * courriel en l'expédiant réellement suppose un serveur SMTP, une boîte de
 * réception et un humain qui regarde. Ici, `check:invitation` la lit.
 */
export function buildInvitation(invitation: Invitation): {
  subject: string
  text: string
  html: string
} {
  const url = loginUrl()
  return {
    subject: invitation.reset
      ? 'SupportH24 — votre mot de passe a été réinitialisé'
      : 'SupportH24 — vos accès',
    text: renderText(invitation, url),
    html: renderHtml(invitation, url),
  }
}
