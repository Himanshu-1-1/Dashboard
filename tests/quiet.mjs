// How the jobs print a test run: how many passed, and of one that did not its name and what was wrong. The jobs' logs are
// public and the tests are not, so the names of the rest stay out of them. By hand, plain `node --test` says more.
export default async function* quiet(source) {
  let bad = 0; let said = false;
  for await (const e of source) {
    const err = e.type === 'test:fail' && e.data.details && e.data.details.error;
    if (e.type === 'test:fail' && !(err && err.failureType === 'subtestsFailed')) {
      bad += 1; yield `not ok: ${e.data.name}\n${String((err && ((err.cause && err.cause.message) || err.message)) || '').split('\n').slice(0, 12).join('\n')}\n`;
    }
    if (e.type === 'test:summary' && !e.data.file) { said = true; yield `${e.data.counts.passed} tests pass, ${e.data.counts.failed} fail\n`; }
  }
  if (!said) yield `${bad} failed\n`;
}
