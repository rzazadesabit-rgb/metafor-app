// Nightly backup: every table as JSON + CSV (opens in Excel), the user list, and files that are not
// in Dropbox yet (unconfirmed documents, profile photos), zipped into Dropbox. Keeps KEEP_DAYS days.
import { env, log, sb, SB, KEY, setStatus, storageGet, dropboxUpload, dropboxRpc, accessToken, bakuNow } from './common.mjs'
import { makeZip } from './zip.mjs'

export const BACKUP_DIR = env('BACKUP_DIR', '/Metafor App Ehtiyat').replace(/\/$/, '')
const KEEP_DAYS = Number(env('BACKUP_KEEP_DAYS', '30'))
const BACKUP_HOUR = Number(env('BACKUP_HOUR', '3')) // Baku time
const TABLES = ['projects', 'budget_items', 'suppliers', 'profiles', 'purchases', 'purchase_lines', 'documents', 'payments',
  'edit_requests', 'boq_imports', 'project_advances', 'system_status', 'schema_migrations']
const ORDER = { schema_migrations: 'name', system_status: 'key' }
const MAX_FILES_BYTES = 120e6 // Dropbox single upload is limited to 150 MB

async function allRows(table) {
  const out = []
  for (let off = 0; ; off += 1000) {
    const rows = await sb(`${table}?select=*&order=${ORDER[table] ?? 'id'}&limit=1000&offset=${off}`)
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

export function toCsv(rows) {
  if (!rows.length) return '\ufeff'
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const cell = (v) => {
    if (v == null) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  // ";" separates columns: Excel with Azerbaijani/European regional settings expects it
  return '\ufeff' + [cols.join(';'), ...rows.map((r) => cols.map((c) => cell(r[c])).join(';'))].join('\r\n')
}

export async function runBackup() {
  const started = new Date()
  const { date } = bakuNow()
  const files = []; const counts = {}; const missing = []
  try {
    if (!(await accessToken())) throw new Error('Dropbox qoşulmayıb')
    const data = {}
    for (const t of TABLES) {
      try { data[t] = await allRows(t) } catch (e) { if (e.status === 404 || /does not exist|schema cache/.test(e.message)) { missing.push(t); continue } throw e }
      counts[t] = data[t].length
      files.push({ name: `cedveller/${t}.json`, data: JSON.stringify(data[t], null, 1) })
      files.push({ name: `excel/${t}.csv`, data: toCsv(data[t]) })
    }
    // users (login emails); passwords are never exported
    const ur = await fetch(`${SB}/auth/v1/admin/users?per_page=1000`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } })
    if (ur.ok) {
      const users = ((await ur.json()).users ?? []).map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at }))
      counts.users = users.length
      files.push({ name: 'cedveller/users.json', data: JSON.stringify(users, null, 1) })
    }
    // files not copied to Dropbox yet
    let bytes = 0; const skipped = []
    const docs = (data.documents ?? []).filter((d) => !d.dropbox_synced_at)
    const avatars = (data.profiles ?? []).filter((p) => p.avatar_url).map((p) => ({ bucket: 'avatars', path: `${p.id}/avatar.jpg` }))
    for (const f of [...docs.map((d) => ({ bucket: 'documents', path: d.storage_path })), ...avatars]) {
      try {
        const { bytes: b } = await storageGet(f.bucket, f.path)
        if (bytes + b.length > MAX_FILES_BYTES) { skipped.push(f.path); continue }
        bytes += b.length; files.push({ name: `fayllar/${f.bucket}/${f.path}`, data: b })
      } catch { skipped.push(f.path) }
    }
    files.push({ name: 'OXU.txt', data: [
      `Metafor app ehtiyat nüsxəsi — ${date}`, '',
      'cedveller/  bazanın bütün cədvəlləri (JSON, bərpa üçün)',
      'excel/      eyni cədvəllər CSV formatında (Excel-də açılır)',
      'fayllar/    hələ Dropbox-a köçürülməmiş sənədlər və profil şəkilləri', '',
      'Təsdiqlənmiş sənədlər ayrıca Dropbox-da "Fiyatlar/Metafor Layihələr" qovluğundadır.',
      'Bazanın quruluşu GitHub-da: supabase/migrations.',
      skipped.length ? `\nZip-ə sığmayan fayllar (${skipped.length}): ${skipped.join(', ')}` : '',
      missing.length ? `\nTapılmayan cədvəllər: ${missing.join(', ')}` : '',
    ].join('\n') })
    const zip = makeZip(files)
    const path = `${BACKUP_DIR}/metafor-${date}.zip`
    await dropboxUpload(path, zip, 'overwrite')
    let removed = 0
    try { removed = await pruneOld() } catch (e) { log('backup prune failed', e.message) }
    const status = { ok: true, at: new Date().toISOString(), date, path, size: zip.length, counts, removed, seconds: Math.round((Date.now() - started) / 1000) }
    await setStatus('backup', status)
    log('backup done', path, zip.length)
    return status
  } catch (e) {
    const status = { ok: false, at: new Date().toISOString(), date, error: String(e.message).slice(0, 500) }
    await setStatus('backup', status)
    log('backup failed', e.message)
    return status
  }
}

async function pruneOld() {
  const cutoff = new Date(Date.now() + 4 * 3600e3 - KEEP_DAYS * 86400e3).toISOString().slice(0, 10)
  let res = await dropboxRpc('files/list_folder', { path: BACKUP_DIR })
  const entries = [...res.entries]
  while (res.has_more) { res = await dropboxRpc('files/list_folder/continue', { cursor: res.cursor }); entries.push(...res.entries) }
  let n = 0
  for (const e of entries) {
    const m = /^metafor-(\d{4}-\d{2}-\d{2})\.zip$/.exec(e.name)
    if (e['.tag'] === 'file' && m && m[1] < cutoff) { await dropboxRpc('files/delete_v2', { path: e.path_lower }); n++ }
  }
  return n
}

// Called every minute: runs once a day after BACKUP_HOUR (Baku), retries hourly if it failed.
let busy = false; let lastTry = 0
export async function backupTick(onResult) {
  if (busy) return
  const now = bakuNow()
  if (now.hour < BACKUP_HOUR) return
  try {
    const rows = await sb('system_status?key=eq.backup&select=value').catch(() => [])
    const last = rows[0]?.value
    if (last?.ok && last.date === now.date) return
    if (Date.now() - lastTry < 3600e3) return
    busy = true; lastTry = Date.now()
    const r = await runBackup()
    onResult?.(r)
  } finally { busy = false }
}
