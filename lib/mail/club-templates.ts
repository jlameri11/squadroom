/**
 * A club's own emails to a trial's families (hiro item 8, 0361): the trial
 * invite, the confirmation, the kind "no", the offer, its reminder and the
 * welcome once it is accepted. THE STANDARD WORDING LIVES HERE and nowhere
 * else; a club's reworded version is a row in `club_email_templates`, and
 * "Reset to the standard wording" removes the row.
 *
 * Every email is rendered here — the club's crest, name and colour around
 * the club's words — whether or not it is sent (a preview, a test, a
 * machine with no mail key). An email, not a page: px is the size mail
 * clients read.
 *
 * Merge fields are `{{name}}`. A SUBJECT never takes a child's name: it is
 * what shows on a lock screen. The message goes to the child's own parent
 * and may name them.
 *
 * No imports, on purpose: a suite renders an email by importing this file
 * directly.
 */
export type ClubEmailKind = 'trial_invite' | 'trial_confirmed' | 'trial_unsuccessful' | 'offer' | 'offer_reminder' | 'offer_accepted'

export type ClubEmailTemplate = { subject: string; body: string }

export const CLUB_EMAIL_KINDS: { kind: ClubEmailKind; label: string; when: string; button: string | null }[] = [
  { kind: 'trial_invite', label: 'Trial invite', when: 'Sent when you invite trialists to a session.', button: 'See the session' },
  { kind: 'trial_confirmed', label: 'Trial confirmed', when: 'Sent when you confirm a trialist’s place at the trial.', button: 'Open Squadroom' },
  { kind: 'trial_unsuccessful', label: 'Unsuccessful', when: 'Sent when you tell a family it is a no this time.', button: null },
  { kind: 'offer', label: 'Offer', when: 'Sent when you offer a place.', button: 'See the offer' },
  { kind: 'offer_reminder', label: 'Offer reminder', when: 'Sent when you remind a family that has not answered.', button: 'See the offer' },
  { kind: 'offer_accepted', label: 'Offer accepted', when: 'Sent once a place is accepted.', button: 'Open Squadroom' },
]

/** What a club can put in an email. `subject: false` fields are a child's and never go in a subject line. */
export const MERGE_FIELDS: { key: string; what: string; subject: boolean }[] = [
  { key: 'parent_first_name', what: 'The parent’s first name', subject: false },
  { key: 'child_first_name', what: 'The child’s first name', subject: false },
  { key: 'club_name', what: 'Your club’s name', subject: true },
  { key: 'trial_name', what: 'The trial', subject: true },
  { key: 'team_name', what: 'The team or squad offered', subject: true },
  { key: 'season', what: 'The season', subject: true },
  { key: 'session_when', what: 'The session’s day and time', subject: true },
  { key: 'session_where', what: 'The session’s ground', subject: true },
  { key: 'accept_by', what: 'The day to answer by', subject: true },
  { key: 'fee_line', what: 'The fee, as one total with any deposit', subject: false },
]

export const DEFAULT_CLUB_EMAILS: Record<ClubEmailKind, ClubEmailTemplate> = {
  trial_invite: {
    subject: 'You are invited to a trial session at {{club_name}}',
    body:
      'Hi {{parent_first_name}},\n\n' +
      'We would like to see {{child_first_name}} at a trial session for {{trial_name}}.\n\n' +
      'When: {{session_when}}\nWhere: {{session_where}}\n\n' +
      'Please bring boots, shin pads and water. Let us know in the app whether {{child_first_name}} can come.\n\n' +
      'See you there,\n{{club_name}}',
  },
  trial_confirmed: {
    subject: 'Your trial place at {{club_name}} is confirmed',
    body:
      'Hi {{parent_first_name}},\n\n' +
      '{{child_first_name}}’s place at {{trial_name}} is confirmed. We are looking forward to it.\n\n' +
      'Session times are in the app. If anything changes, we will tell you there first.\n\n' +
      '{{club_name}}',
  },
  trial_unsuccessful: {
    subject: 'An update from {{club_name}} about the trial',
    body:
      'Hi {{parent_first_name}},\n\n' +
      'Thank you for bringing {{child_first_name}} to {{trial_name}}. It takes courage to trial, and {{child_first_name}} should be proud of the effort.\n\n' +
      'We had more players than places this time, and we are not able to offer {{child_first_name}} a place in this squad. That is a decision about numbers and the make-up of one team this season, not about {{child_first_name}}’s future in the game.\n\n' +
      'We would be glad to see {{child_first_name}} at a future trial, and we are happy to talk about other teams and programs that may suit.\n\n' +
      'With thanks,\n{{club_name}}',
  },
  offer: {
    subject: 'A place has been offered at {{club_name}}',
    body:
      'Hi {{parent_first_name}},\n\n' +
      'Good news: we would like to offer {{child_first_name}} a place in {{team_name}} for {{season}}.\n\n' +
      '{{fee_line}}\n\n' +
      'Please answer by {{accept_by}}. After that day the place may be offered to another player.\n\n' +
      'To accept, open the offer, read and sign our Code of Conduct, and pay the deposit. The link is for your account only.\n\n' +
      '{{club_name}}',
  },
  offer_reminder: {
    subject: 'A place at {{club_name}} is waiting for your answer',
    body:
      'Hi {{parent_first_name}},\n\n' +
      'A reminder that {{child_first_name}}’s place in {{team_name}} is waiting for your answer. Please accept or decline by {{accept_by}}.\n\n' +
      'If you have decided not to take it, declining lets us offer the place to another player.\n\n' +
      '{{club_name}}',
  },
  offer_accepted: {
    subject: 'Welcome to {{team_name}} at {{club_name}}',
    body:
      'Hi {{parent_first_name}},\n\n' +
      'Thank you. {{child_first_name}}’s place in {{team_name}} for {{season}} is confirmed.\n\n' +
      'The team chat, training times and fixtures are in the app now. {{fee_line}}\n\n' +
      'Welcome to the club,\n{{club_name}}',
  },
}

export type ClubEmailFields = Partial<Record<string, string | null | undefined>>

export type ClubBrand = { name: string; logo_url?: string | null; primary_colour?: string | null }

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Fill `{{field}}`. A field with nothing to say leaves nothing; in a subject a child's field is never filled. */
export function fillTemplate(text: string, fields: ClubEmailFields, forSubject = false): string {
  const allowed = new Set(MERGE_FIELDS.filter((f) => !forSubject || f.subject).map((f) => f.key))
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, key: string) => {
    const k = key.toLowerCase()
    if (!allowed.has(k)) return ''
    return (fields[k] ?? '').toString()
  })
}

/** Black or white, whichever reads on the club's colour. */
function inkFor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return '#ffffff'
  const n = parseInt(m[1], 16)
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return L > 0.45 ? '#101012' : '#ffffff'
}

/**
 * One email, ready to send: the subject, the plain text and the HTML with
 * the club's crest, name and colour. `template` is the club's reworded
 * version, or nothing for the standard wording. `link` becomes the button.
 */
export function renderClubEmail(p: {
  kind: ClubEmailKind
  template?: ClubEmailTemplate | null
  club: ClubBrand
  fields: ClubEmailFields
  link?: string | null
  /** The site's address, so a crest stored as a path can be shown in an inbox. */
  site?: string
}): { subject: string; text: string; html: string } {
  const tpl = p.template && p.template.subject?.trim() && p.template.body?.trim() ? p.template : DEFAULT_CLUB_EMAILS[p.kind]
  const fields: ClubEmailFields = { club_name: p.club.name, ...p.fields }
  const tidy = (s: string) => s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').trim()
  const subject = tidy(fillTemplate(tpl.subject, fields, true)).replace(/\s*\n\s*/g, ' ').slice(0, 150) || `A message from ${p.club.name}`
  const body = tidy(fillTemplate(tpl.body, fields))
  const button = CLUB_EMAIL_KINDS.find((k) => k.kind === p.kind)?.button ?? null
  const colour = /^#?[0-9a-f]{6}$/i.test((p.club.primary_colour ?? '').trim()) ? `#${(p.club.primary_colour as string).trim().replace(/^#/, '')}` : '#101012'
  const ink = inkFor(colour)
  const logo = p.club.logo_url ? (/^https?:\/\//i.test(p.club.logo_url) ? p.club.logo_url : `${(p.site ?? '').replace(/\/$/, '')}${p.club.logo_url.startsWith('/') ? '' : '/'}${p.club.logo_url}`) : null

  const text = body + (p.link && button ? `\n\n${button}: ${p.link}` : '') + `\n\nSent by ${p.club.name} through Squadroom.`
  const paragraphs = body
    .split(/\n{2,}/)
    .map((para) => `<p style="margin:0 0 14px;font-size:16px;line-height:24px;color:#101012">${esc(para).replace(/\n/g, '<br>')}</p>`)
    .join('')
  const html =
    `<div style="background:#f4f4f5;padding:24px 12px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif">` +
    `<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">` +
    `<div data-club-header style="background:${colour};color:${ink};padding:16px 20px">` +
    (logo ? `<img data-club-crest src="${esc(logo)}" alt="${esc(p.club.name)} crest" width="44" height="44" style="display:inline-block;vertical-align:middle;width:44px;height:44px;object-fit:contain;border-radius:8px;margin-right:12px">` : '') +
    `<span style="display:inline-block;vertical-align:middle;font-size:18px;font-weight:700;color:${ink}">${esc(p.club.name)}</span>` +
    `</div>` +
    `<div style="padding:22px 20px 8px">${paragraphs}` +
    (p.link && button
      ? `<p style="margin:6px 0 18px"><a href="${esc(p.link)}" style="display:inline-block;background:${colour};color:${ink};padding:12px 18px;border-radius:10px;text-decoration:none;font-size:16px;font-weight:600">${esc(button)}</a></p>`
      : '') +
    `</div>` +
    `<p style="margin:0;padding:12px 20px 18px;font-size:12px;line-height:18px;color:#6b6b73">Sent by ${esc(p.club.name)} through Squadroom.` +
    (p.kind === 'offer' || p.kind === 'offer_reminder' ? ' The link opens the offer for your account only, after you sign in.' : '') +
    `</p></div></div>`
  return { subject, text, html }
}

/** What a preview is filled with: nobody real. */
export const SAMPLE_FIELDS: ClubEmailFields = {
  parent_first_name: 'Alex',
  child_first_name: 'Sam',
  trial_name: 'Under 10s trial',
  team_name: 'Under 10 Blue',
  season: '2027',
  session_when: 'Saturday 16 January, 9:00 am',
  session_where: 'Main Oval, Field 2',
  accept_by: 'Friday 29 January',
  fee_line: 'The fee is $300.00: a deposit of $100.00 now, and the rest of $200.00 by 1 March.',
}
