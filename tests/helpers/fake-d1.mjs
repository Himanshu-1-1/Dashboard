/* A stand-in for Cloudflare D1 over node:sqlite, with the few calls backend/worker.js makes. Tests only. */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function fakeD1(schemaPath) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(schemaPath, 'utf8'));
  const stmt = (sql, args = []) => {
    /* D1 takes ?1, ?2 ...; node:sqlite binds them by position too. */
    const run = () => db.prepare(sql);
    return {
      bind: (...a) => stmt(sql, a),
      first: async () => run().get(...args) ?? null,
      all: async () => ({ results: run().all(...args) }),
      run: async () => { const r = run().run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
      raw: () => ({ sql, args }),
    };
  };
  return {
    prepare: (sql) => stmt(sql),
    batch: async (list) => list.map((s) => { const { sql, args } = s.raw(); const p = db.prepare(sql); return /^\s*select/i.test(sql) ? { results: p.all(...args) } : (p.run(...args), { results: [] }); }),
    sqlite: db,
  };
}
