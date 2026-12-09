/* How the data key is derived from DASH_PASSCODE. One copy, read by scripts/lock_site.mjs (which locks the data) and
   backend/derive.mjs (which tells the Ask Claude backend how to recognize an unlocked dashboard). */
export const KDF = { name: 'PBKDF2-SHA256', iterations: 600000, salt: 'campaign-command-center|Himanshu-1-1/Dashboard|v1' };
