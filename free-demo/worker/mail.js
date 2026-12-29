/* The one email the free demo sends: the link and the password (Hemang, Dec 29, 2026: emailing passwords "Yes", from
   info@techtranspire.com). It goes out through Microsoft 365, by an app that may send as that one mailbox and nothing
   else (docs/notes/free-demo.md says how it is set up). It is never kept in Sent Items: that mailbox is read by other
   tools, and a password has no business lying there. */

const str = (v) => (v == null ? '' : String(v));
const esc = (v) => str(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NEEDED = ['M365_TENANT_ID', 'M365_CLIENT_ID', 'M365_CLIENT_SECRET', 'MAIL_FROM'];
export const mailReady = (env) => NEEDED.every((k) => str(env[k]).trim());

export class MailFailed extends Error { constructor(why) { super(why); this.why = why; } }

/* A token is good for about an hour; it is kept in memory only, while this copy of the worker lives. */
let kept = null;
export const forgetToken = () => { kept = null; };
export async function tokenFor(env, now) {
  const id = `${env.M365_TENANT_ID}|${env.M365_CLIENT_ID}|${str(env.M365_CLIENT_SECRET).length}`;
  if (kept && kept.id === id && kept.until > now.getTime()) return kept.token;
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(str(env.M365_TENANT_ID).trim())}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: str(env.M365_CLIENT_ID).trim(), client_secret: str(env.M365_CLIENT_SECRET).trim(), scope: 'https://graph.microsoft.com/.default' }),
  });
  let j = null; try { j = await res.json(); } catch (err) { j = null; }
  if (!res.ok || !j || !j.access_token) throw new MailFailed(`Microsoft gave no token (${res.status}${j && j.error_codes ? ', AADSTS' + str(j.error_codes[0]) : j && j.error ? ', ' + str(j.error).slice(0, 40) : ''})`);
  kept = { id, token: j.access_token, until: now.getTime() + Math.max(60, Number(j.expires_in) - 300 || 0) * 1000 };
  return kept.token;
}

/* The email itself. Plain words, one button, the password in the open, and nothing that loads from anywhere. */
export function letterFor({ first, link, password, brand, site, privacy, from }) {
  const p = (html, style) => `<p style="margin:0 0 16px;${style || ''}">${html}</p>`;
  const host = str(site).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  return {
    subject: `Your dashboard is ready, ${first}`,
    html: `<!DOCTYPE html><html lang="en"><body style="margin:0;padding:24px 12px;background:#eae8e1;color:#0b0b0b;font:16px/1.5 'Segoe UI',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#fcfcfb;border-radius:12px"><tr><td style="padding:28px">
${p(`<b>${esc(brand)}</b>`, 'color:#52514e;font-size:14px;')}
${p(`Hi ${esc(first)},`)}
${p('Your dashboard is ready. The company in it is made up, so you can press anything.')}
<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#17324d;color:#ffffff;text-decoration:none;font-weight:600">Open my dashboard</a></p>
${p('For your next visit, sign in with this email address and this password:', 'margin-bottom:8px;')}
<p style="margin:0 0 24px;font:600 18px/1.4 Consolas,Menlo,monospace;letter-spacing:1px">${esc(password)}</p>
${p('Inside, press Make it yours and tell it how you sell. Every tab follows.')}
${p('The button works for 30 days. After that, use the password, or ask for a new email on the same page.', 'color:#52514e;font-size:14px;')}
${p(`If you did not ask for this, ignore it. Questions? Reply to this email and it reaches us at ${esc(from)}.`, 'color:#52514e;font-size:14px;margin-bottom:0;')}
</td></tr></table>
<p style="max-width:540px;margin:16px auto 0;color:#52514e;font-size:12px;line-height:1.5">${esc(brand)}, a DBA of Akhani LLC, Dallas-Fort Worth. <a href="${esc(site)}" style="color:#52514e">${esc(host)}</a>, <a href="${esc(privacy)}" style="color:#52514e">privacy policy</a></p>
</td></tr></table></body></html>`,
  };
}

export async function sendLetter(env, now, to, letter) {
  const token = await tokenFor(env, now);
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(str(env.MAIL_FROM).trim())}/sendMail`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ message: { subject: letter.subject, body: { contentType: 'HTML', content: letter.html }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: false }),
  });
  if (res.status === 202) return true;
  if (res.status === 401) forgetToken();
  let code = ''; try { code = str((await res.json()).error.code).slice(0, 60); } catch (err) { code = ''; }
  throw new MailFailed(`Microsoft would not send it (${res.status}${code ? ', ' + code : ''})`);
}
