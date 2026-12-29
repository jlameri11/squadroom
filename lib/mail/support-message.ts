import { escapeHtml } from './resend'

/** A message from /support, forwarded to the support inbox (0336). An email, not a page: px is the size mail clients read. */
export function supportMessageEmail(p: { name: string; email: string; message: string }) {
  return {
    text: `${p.name} <${p.email}> wrote from the support page:\n\n${p.message}`,
    html:
      `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;color:#0B0B0C">` +
      `<p style="font-size:13px;color:#6b6b73">${escapeHtml(p.name)} &lt;${escapeHtml(p.email)}&gt; wrote from the support page:</p>` +
      `<p style="font-size:15px;white-space:pre-wrap">${escapeHtml(p.message)}</p></div>`,
  }
}
