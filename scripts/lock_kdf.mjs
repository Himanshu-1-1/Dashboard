/* The keys behind the dashboard's sign-in, in one place (Hemang, Dec 11, 2026: logins are managed from the dashboard).

   Everything comes from one root, worked out from the MAIL_KEY secret: nobody on the team holds that key, unlike the
   old shared passcode, so knowing a password or the passcode never lets anyone derive the data key.

     data root   HMAC-SHA256 over MAIL_KEY's private key (PKCS#8 DER), label cc-data-root-v1. The Ask Claude backend
                 holds it as the DATA_ROOT secret (backend/derive.mjs puts it there).
     data key    HMAC-SHA256(root, cc-data-key-v1|<epoch>). The build locks the data with the key for the epoch the
                 backend names; the backend hands that key to a signed-in device. Removing someone, resetting a
                 password, signing a person out everywhere or retiring the shared passcode moves the epoch on, so the
                 next build is locked with a key the removed device never had.
     part key    HMAC-SHA256(data key, cc-part-key-v1|<part>). A part of the data (scripts/data_parts.mjs) is locked
                 with its own key as well. A login limited to some parts (backend/scope.js) is handed those keys and
                 never the data key; a part key does not lead back to the data key or to another part's key.
     pepper      HMAC-SHA256(root, cc-signin-pepper-v1). The backend keeps HMAC(pepper, verifier) for each person.
     verifier    PBKDF2-SHA256(password, SIGNIN.salt, 600,000), worked out in the browser, so a password never leaves it.

   Read by scripts/lock_site.mjs, backend/derive.mjs and the tests. backend/logins.js works out the same values with
   WebCrypto from DATA_ROOT; tests/logins.test.mjs checks that the two agree. Node only. */
import { createHash, createHmac, createPrivateKey, pbkdf2Sync } from 'node:crypto';

export const SIGNIN = { kdf: 'PBKDF2-SHA256', iterations: 600000, salt: 'campaign-command-center|signin|v1' };

const hmac = (key, label) => createHmac('sha256', key).update(label).digest();

/* `pem` is MAIL_KEY's text or a KeyObject. The DER form is canonical, so the same key gives the same root however
   the PEM was wrapped or spaced. */
export const dataRootFrom = (pem) => {
  const key = typeof pem === 'string' ? createPrivateKey(pem) : pem;
  return hmac(key.export({ type: 'pkcs8', format: 'der' }), 'cc-data-root-v1');
};
export const dataKeyFor = (root, epoch) => hmac(root, 'cc-data-key-v1|' + Number(epoch));
export const partKeyFor = (root, epoch, part) => hmac(dataKeyFor(root, epoch), 'cc-part-key-v1|' + String(part));
export const rootIdOf = (root) => createHash('sha256').update(root).digest('hex').slice(0, 12);
export const pepperOf = (root) => hmac(root, 'cc-signin-pepper-v1');
export const deployAuthOf = (root) => hmac(root, 'cc-deploy-check-v1').toString('base64url');
/* The hourly ops job's proof to the backend when it stores a review of an incoming document (backend/logins.js isJob). */
export const jobAuthOf = (root) => hmac(root, 'cc-job-key-v1').toString('base64url');
/* A person's own task list is listed in the public lock header under a name made from its key, never from the person's
   name: only the device holding the key can tell which entry is its own. The page works out the same (index.html). */
export const tasksIdOf = (partKey) => 'tasks-' + createHash('sha256').update(partKey).digest('hex').slice(0, 16);
export const verifierOf = (password) => pbkdf2Sync(Buffer.from(String(password), 'utf8'), Buffer.from(SIGNIN.salt, 'utf8'), SIGNIN.iterations, 32, 'sha256');
/* What the backend stores for a password: the verifier under the pepper, as hex. */
export const vhashOf = (root, verifier) => createHmac('sha256', pepperOf(root)).update(verifier).digest('hex');
