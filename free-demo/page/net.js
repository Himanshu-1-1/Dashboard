/* How the page talks to the free demo's backend (free-demo/worker), and the one thing it keeps in this browser: the
   token of the sign-in. A password is turned into a hash here, so whatever somebody types never leaves their browser. */
(() => {
  'use strict';
  const API = (window.FD_SITE || {}).api || ''; const KEY = 'fd-session-v1'; const STORES = ['localStorage', 'sessionStorage'];
  let token = ''; STORES.forEach((s) => { try { token = token || window[s].getItem(KEY) || ''; } catch (e) { /* a private window: it lasts the visit */ } });
  const keep = (t, stay) => { token = t; STORES.forEach((s) => { try { if (t && s === (stay ? STORES[0] : STORES[1])) window[s].setItem(KEY, t); else window[s].removeItem(KEY); } catch (e) { /* the same */ } }); };
  const fail = (message, code, status) => Object.assign(new Error(message), { code, status });
  const call = async (method, path, body, o) => {
    const last = Boolean(o && o.last); let res; let j = null;
    try { res = await fetch(API + path, { method, cache: 'no-store', credentials: 'omit', keepalive: last, headers: Object.assign({}, body ? { 'content-type': 'application/json' } : {}, token ? { authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined, signal: last || !AbortSignal.timeout ? undefined : AbortSignal.timeout(30000) }); } catch (e) { throw fail('The page could not reach us. Check your connection and try again.', 'offline', 0); }
    if (res.ok && o && o.blob) return res.blob();
    try { j = await res.json(); } catch (e) { j = null; }
    if (!res.ok || !j || !j.ok) throw fail((j && j.error) || 'Something went wrong on our side. Try again.', (j && j.code) || 'error', res.status);
    return j;
  };
  const proof = async (email, password) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`free-demo|${email.trim().toLowerCase()}|${password.toUpperCase().replace(/[^A-Z0-9]/g, '')}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const signedIn = async (body, stay) => { const r = await call('POST', '/api/signin', Object.assign(body, { keep: stay })); keep(r.token, stay); return r; };
  window.FD_NET = {
    has: () => Boolean(token), forget: () => keep('', false),
    signup: (o) => call('POST', '/api/signup', o),
    link: (k) => call('POST', '/api/link', { k }),
    signin: async (email, password, stay) => signedIn({ email: email.trim().toLowerCase(), v: await proof(email, password) }, stay),
    signinLink: (k, stay) => signedIn({ k }, stay),
    me: () => call('GET', '/api/me'),
    save: (o, last) => call('POST', '/api/save', o, { last }),
    site: (site) => call('POST', '/api/site', { site }),
    picture: (u) => call('GET', '/api/picture?u=' + encodeURIComponent(u), null, { blob: true }),
    signout: async () => { try { await call('POST', '/api/signout', {}); } catch (e) { /* signed out here either way */ } keep('', false); },
  };
})();
