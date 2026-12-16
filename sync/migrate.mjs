// Applies new database changes (supabase/migrations/*.sql, copied into the image) through the
// public.apply_migration() function, which only the service key may call. Each file runs once.
import fs from 'node:fs'
import path from 'node:path'
import { log, sb, setStatus } from './common.mjs'

const DIR = new URL('./migrations/', import.meta.url).pathname

export async function runMigrations(dir = DIR) {
  if (!fs.existsSync(dir)) return { applied: [], skipped: 'no migrations folder' }
  let done
  try { done = new Set((await sb('schema_migrations?select=name')).map((r) => r.name)) }
  catch (e) { log('migrations: not set up yet', e.message); return { applied: [], skipped: 'not set up' } }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  const applied = []
  for (const f of files) {
    const name = f.replace(/\.sql$/, '')
    if (done.has(name)) continue
    const sql = fs.readFileSync(path.join(dir, f), 'utf8')
    try {
      await sb('rpc/apply_migration', { method: 'POST', body: JSON.stringify({ p_name: name, p_sql: sql }) })
      applied.push(name); log('migration applied', name)
    } catch (e) {
      log('migration failed', name, e.message)
      await setStatus('migrations', { ok: false, failed: name, error: String(e.message).slice(0, 500), at: new Date().toISOString() })
      return { applied, failed: name, error: e.message }
    }
  }
  await setStatus('migrations', { ok: true, last: files.at(-1)?.replace(/\.sql$/, '') ?? null, at: new Date().toISOString() })
  return { applied }
}
