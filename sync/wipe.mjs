// One-time start-from-zero (Sabit, 2026-12-18): backup first, then remove all test data.
// Keeps admin logins (and their profile photos); removes every other login, all projects, budgets,
// suppliers, purchases, payments, documents and their files. Runs once (system_status 'wipe-2026-12-18').
import { SB, KEY, sb, setStatus, log } from './common.mjs'
import { runBackup } from './backup.mjs'

const FLAG = 'wipe-2026-12-18'
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }

async function listAll(bucket, prefix = '') {
  const out = []
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${SB}/storage/v1/object/list/${bucket}`, { method: 'POST', headers: H, body: JSON.stringify({ prefix, limit: 1000, offset }) })
    if (!r.ok) throw new Error(`storage list ${r.status}: ${(await r.text()).slice(0, 200)}`)
    const items = await r.json()
    for (const it of items) {
      const p = prefix ? `${prefix}/${it.name}` : it.name
      if (it.id) out.push(p); else out.push(...await listAll(bucket, p))
    }
    if (items.length < 1000) return out
  }
}
async function removeFiles(bucket, paths) {
  for (let i = 0; i < paths.length; i += 100) {
    const r = await fetch(`${SB}/storage/v1/object/${bucket}`, { method: 'DELETE', headers: H, body: JSON.stringify({ prefixes: paths.slice(i, i + 100) }) })
    if (!r.ok) throw new Error(`storage delete ${r.status}: ${(await r.text()).slice(0, 200)}`)
  }
}
const del = (table) => sb(`${table}?id=not.is.null`, { method: 'DELETE' })

export async function wipeOnce() {
  const done = await sb(`system_status?key=eq.${FLAG}&select=value`)
  if (done[0]?.value?.ok) return
  log('wipe: backup first')
  const b = await runBackup()
  if (!b?.ok) { await setStatus(FLAG, { ok: false, error: `backup failed: ${b?.error}` }); throw new Error(`wipe stopped, backup failed: ${b?.error}`) }

  const docs = await listAll('documents')
  await removeFiles('documents', docs)
  for (const t of ['purchase_lines', 'documents', 'payments', 'edit_requests', 'boq_imports', 'purchases', 'budget_items', 'projects', 'suppliers']) await del(t)

  const admins = new Set((await sb('profiles?role=eq.admin&select=id')).map((p) => p.id))
  const ur = await fetch(`${SB}/auth/v1/admin/users?per_page=1000`, { headers: H })
  const users = (await ur.json()).users ?? []
  let removedUsers = 0
  for (const u of users) {
    if (admins.has(u.id)) continue
    const r = await fetch(`${SB}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers: H })
    if (r.ok) removedUsers++; else log('wipe: user not removed', u.id, r.status)
  }
  const avatars = (await listAll('avatars')).filter((p) => !admins.has(p.split('/')[0]))
  if (avatars.length) await removeFiles('avatars', avatars)
  await sb('system_status?or=(key.like.report:*,key.eq.reports)', { method: 'DELETE' })
  const value = { ok: true, at: new Date().toISOString(), backup: b.path ?? b.file ?? null, files: docs.length, users: removedUsers }
  await setStatus(FLAG, value)
  log('wipe done', JSON.stringify(value))
}
