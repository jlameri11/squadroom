import { escapeHtml } from './resend'

/**
 * A league's invite to a club, as an email (0334). An email, not a page: px
 * is the size mail clients read.
 */
export function clubInviteEmail(p: { organiser: string; club: string; competition: string; link: string }) {
  const text =
    `${p.organiser} has put ${p.club} on the draw for ${p.competition} and invites you to manage your team on Squadroom.\n\n` +
    `${p.link}\n\nThe link is for whoever runs ${p.club}. If that isn’t you, ignore this email.`
  const html =
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;color:#101012">` +
    `<p style="font-size:16px">${escapeHtml(p.organiser)} has put <b>${escapeHtml(p.club)}</b> on the draw for <b>${escapeHtml(p.competition)}</b> and invites you to manage your team on Squadroom.</p>` +
    `<p><a href="${escapeHtml(p.link)}" style="display:inline-block;background:#101012;color:#ffffff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:600">Open the invite</a></p>` +
    `<p style="font-size:12px;color:#6b6b73">The link is for whoever runs ${escapeHtml(p.club)}. If that isn’t you, ignore this email.</p></div>`
  return { text, html }
}
