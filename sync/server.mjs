// Metafor server (Coolify app "metafor-dropbox-sync").
// - every minute: copies confirmed documents to Dropbox (project folder + price-database inbox)
// - Claude reading API for the scheduled Claude task (invoices and BOQs)
// - nightly backup to Dropbox, push notifications for over-budget purchases
// - per-project Excel report in Dropbox (nightly + on demand)
// - admin actions (invite employees), and applies new database changes on start
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, DROPBOX_APP_KEY, DROPBOX_APP_SECRET, PUBLIC_URL,
//      SETUP_KEY (protects the connect page), DROPBOX_PROJECTS_ROOT, DROPBOX_INBOX, CLAUDE_KEY, APP_URL,
//      optional DROPBOX_API / DROPBOX_CONTENT / DROPBOX_AUTH (base URLs, for tests), INTERVAL_SECONDS,
//      BACKUP_DIR, BACKUP_HOUR, BACKUP_KEEP_DAYS, NO_TIMERS=1 (tests).
import { rates } from './fx.mjs'
import http from 'node:http'
import { env, SB, APP_KEY, APP_SECRET, API, AUTH, log, sb, getSecret, setSecret, accessToken, resetDropboxToken,
  dropboxUpload, storageGet, cors, json, readBody, clean, userFromRequest } from './common.mjs'
import { runMigrations } from './migrate.mjs'
import { backupTick } from './backup.mjs'
import { vapid, overBudgetTick, rejectTick, uploadTick, notify } from './push.mjs'
import { adminApi } from './admin.mjs'
import { runReport, reportTick } from './report.mjs'
import { wipeOnce } from './wipe.mjs'

const PUBLIC_URL = env('PUBLIC_URL', '').replace(/\/$/, '')
const SETUP_KEY = env('SETUP_KEY', '')
const ROOT = env('DROPBOX_PROJECTS_ROOT', '/Fiyatlar/Metafor Layihələr').replace(/\/$/, '')
const INBOX = env('DROPBOX_INBOX', '/Fiyatlar/Claude Qiymət bazası/Gelen_teklifler').replace(/\/$/, '')
const INTERVAL = Number(env('INTERVAL_SECONDS', '60')) * 1000
const MAX_ATTEMPTS = 5
const CLAUDE_KEY = env('CLAUDE_KEY', '')

// ---------------------------------------------------------------- naming
export function names(doc) {
  const p = doc.purchases || {}
  const date = p.purchase_date || String(doc.created_at).slice(0, 10)
  const supplier = clean(p.suppliers?.name) || 'Təchizatçı'
  const no = clean(p.document_no) || clean(p.purchase_no) || ''
  const ext = (doc.file_name.match(/\.[A-Za-z0-9]{1,5}$/) || [''])[0].toLowerCase()
  const base = [date, supplier, no].filter(Boolean).join('_').slice(0, 120)
  const proj = doc.projects ? clean(`${doc.projects.code} - ${doc.projects.name}`) : 'Layihəsiz'
  return { projectPath: `${ROOT}/${proj}/${base}${ext}`, inboxPath: `${INBOX}/${base}${ext}` }
}

// ---------------------------------------------------------------- sync loop
let running = false
export async function syncOnce() {
  if (running) return; running = true
  try {
    if (!(await accessToken())) return // not connected yet
    const docs = await sb(`documents?dropbox_synced_at=is.null&dropbox_attempts=lt.${MAX_ATTEMPTS}&order=created_at.asc&limit=20` +
      '&purchases.status=eq.confirmed&select=id,storage_path,file_name,created_at,dropbox_attempts,projects(code,name),purchases!inner(purchase_no,purchase_date,document_no,status,suppliers(name))')
    for (const d of docs) {
      try {
        const { bytes } = await storageGet('documents', d.storage_path)
        const { projectPath, inboxPath } = names(d)
        const saved = await dropboxUpload(projectPath, bytes)
        await dropboxUpload(inboxPath, bytes)
        await sb(`documents?id=eq.${d.id}`, { method: 'PATCH', body: JSON.stringify({ dropbox_synced_at: new Date().toISOString(), dropbox_path: saved, dropbox_error: null }) })
        log('copied', d.storage_path, '->', saved)
      } catch (e) {
        log('failed', d.storage_path, e.message)
        await sb(`documents?id=eq.${d.id}`, { method: 'PATCH', body: JSON.stringify({ dropbox_attempts: d.dropbox_attempts + 1, dropbox_error: String(e.message).slice(0, 500) }) }).catch(() => {})
      }
    }
  } catch (e) { log('sync error', e.message) } finally { running = false }
}

// ---------------------------------------------------------------- Claude reading API
// Used by the scheduled Claude task: list purchases waiting to be read, download their files,
// and post back what Claude read. Protected by the CLAUDE_KEY header.
const num = (v) => { if (v == null || v === '') return null; const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function cleanDraft(d) {
  const str = (v, n = 300) => (v == null ? null : String(v).trim().slice(0, n) || null)
  const vat = ['Included', 'Excluded', 'No VAT'].includes(d?.vat_mode) ? d.vat_mode : null
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d?.date ?? '')) ? d.date : null
  const lines = (Array.isArray(d?.lines) ? d.lines : []).slice(0, 200).map((l) => ({
    description: str(l?.description, 300) ?? '', brand: str(l?.brand, 100), unit: str(l?.unit, 20) ?? 'ədəd',
    quantity: num(l?.quantity) ?? 0, unit_price: num(l?.unit_price) ?? 0, unsure: !!l?.unsure,
    budget_item_id: UUID.test(String(l?.budget_item_id ?? '')) ? String(l.budget_item_id) : null,
  })).filter((l) => l.description)
  return {
    date, document_no: str(d?.document_no, 60), supplier_name: str(d?.supplier_name, 150), supplier_vat_no: str(d?.supplier_vat_no, 20),
    vat_mode: vat, vat_rate: num(d?.vat_rate), doc_total: num(d?.doc_total), net_total: num(d?.net_total), discount: num(d?.discount), currency: ['AZN', 'USD', 'EUR'].includes(String(d?.currency ?? '').toUpperCase()) ? String(d.currency).toUpperCase() : null,
    paid_hint: str(d?.paid_hint, 100), notes: str(d?.notes, 1000), unsure_fields: Array.isArray(d?.unsure_fields) ? d.unsure_fields.map(String).slice(0, 20) : [], lines,
  }
}

async function claudeApi(req, res, url) {
  if (!CLAUDE_KEY || req.headers['x-claude-key'] !== CLAUDE_KEY) return json(res, 403, { error: 'forbidden' })
  if (req.method === 'GET' && url.pathname === '/claude/pending') {
    const rows = await sb('purchases?status=eq.reading&order=created_at.asc&limit=20' +
      '&select=id,purchase_no,created_at,draft_project_id,claude_note,projects:draft_project_id(code,name),documents(id,file_name)')
    const suppliers = await sb('suppliers?select=name,vat_no&order=name')
    const pids = [...new Set(rows.map((p) => p.draft_project_id).filter(Boolean))]
    const budget = pids.length ? await sb(`budget_items?project_id=in.(${pids.join(',')})&select=id,project_id,item_code,description,unit,unit_price,brand&order=item_code`) : []
    const boqs = await sb('boq_imports?status=eq.reading&order=created_at.asc&limit=5&select=id,file_name,projects(code,name)').catch(() => [])
    return json(res, 200, {
      purchases: rows.map((p) => ({ purchase_id: p.id, purchase_no: p.purchase_no, project: p.projects ? `${p.projects.code} - ${p.projects.name}` : null,
        note_from_uploader: p.claude_note || null, // hints from the person who uploaded it: follow them when reading the document
        files: (p.documents || []).map((d) => ({ name: d.file_name, url: `${PUBLIC_URL}/claude/file/${d.id}` })),
        budget_items: budget.filter((b) => b.project_id === p.draft_project_id).map(({ project_id, ...b }) => b) })),
      boqs: boqs.map((b) => ({ boq_id: b.id, project: b.projects ? `${b.projects.code} - ${b.projects.name}` : null, file: { name: b.file_name, url: `${PUBLIC_URL}/claude/boq-file/${b.id}` } })),
      known_suppliers: suppliers,
    })
  }
  const fm = url.pathname.match(/^\/claude\/file\/([0-9a-f-]{36})$/)
  if (req.method === 'GET' && fm) {
    const [d] = await sb(`documents?id=eq.${fm[1]}&select=storage_path,file_name`)
    if (!d) return json(res, 404, { error: 'not found' })
    return sendFile(res, d.storage_path)
  }
  const bm = url.pathname.match(/^\/claude\/boq-file\/([0-9a-f-]{36})$/)
  if (req.method === 'GET' && bm) {
    const [b] = await sb(`boq_imports?id=eq.${bm[1]}&select=storage_path`)
    if (!b) return json(res, 404, { error: 'not found' })
    return sendFile(res, b.storage_path)
  }
  if (req.method === 'POST' && url.pathname === '/claude/boq-result') {
    let body; try { body = JSON.parse(await readBody(req)) } catch { return json(res, 400, { error: 'invalid json' }) }
    if (!UUID.test(String(body.boq_id))) return json(res, 400, { error: 'boq_id required' })
    const items = cleanBoq(body.items)
    const patch = { status: 'review', ai_read_at: new Date().toISOString(), ai_error: body.error ? String(body.error).slice(0, 500) : null, draft: { items, notes: body.notes ? String(body.notes).slice(0, 1000) : null } }
    const out = await sb(`boq_imports?id=eq.${body.boq_id}&status=eq.reading`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) })
    if (!out?.length) return json(res, 409, { error: 'not waiting to be read' })
    log('claude read boq', out[0].file_name, items.length, 'items')
    return json(res, 200, { ok: true, items: items.length })
  }
  if (req.method === 'POST' && url.pathname === '/claude/result') {
    let body; try { body = JSON.parse(await readBody(req)) } catch { return json(res, 400, { error: 'invalid json' }) }
    if (!/^[0-9a-f-]{36}$/.test(String(body.purchase_id))) return json(res, 400, { error: 'purchase_id required' })
    const patch = body.error
      ? { status: 'review', ai_error: String(body.error).slice(0, 500), ai_read_at: new Date().toISOString(), draft: { lines: [] } }
      : { status: 'review', ai_error: null, ai_read_at: new Date().toISOString(), draft: cleanDraft(body.draft) }
    if (!body.error && patch.draft.lines.some((l) => l.budget_item_id)) {
      const [p] = await sb(`purchases?id=eq.${body.purchase_id}&select=draft_project_id`)
      const ok = new Set(p?.draft_project_id ? (await sb(`budget_items?project_id=eq.${p.draft_project_id}&select=id`)).map((b) => b.id) : [])
      for (const l of patch.draft.lines) if (l.budget_item_id && !ok.has(l.budget_item_id)) l.budget_item_id = null
    }
    const out = await sb(`purchases?id=eq.${body.purchase_id}&status=eq.reading`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) })
    if (!out?.length) return json(res, 409, { error: 'not waiting to be read' })
    log('claude read', out[0].purchase_no, body.error ? `error: ${body.error}` : `${patch.draft.lines.length} lines`)
    return json(res, 200, { ok: true, purchase_no: out[0].purchase_no, lines: patch.draft.lines.length })
  }
  return json(res, 404, { error: 'not found' })
}

async function sendFile(res, path) {
  try {
    const { bytes, type } = await storageGet('documents', path)
    res.writeHead(200, { 'Content-Type': type }); res.end(Buffer.from(bytes))
  } catch (e) { json(res, 502, { error: e.message }) }
}

export function cleanBoq(items) {
  const str = (v, n) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim().slice(0, n) || null)
  return (Array.isArray(items) ? items : []).slice(0, 3000).map((it, i) => ({
    code: str(it?.code, 40) ?? `B-${String(i + 1).padStart(3, '0')}`, description: str(it?.description, 500) ?? '',
    unit: str(it?.unit, 20) ?? 'ədəd', quantity: num(it?.quantity) ?? 0, brand: str(it?.brand, 200), section: str(it?.section, 200),
    material_price: num(it?.material_price), labour_price: num(it?.labour_price), unit_price: num(it?.unit_price),
  })).filter((it) => it.description)
}

// ---------------------------------------------------------------- connect page
const page = (body) => `<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Metafor Dropbox</title>
<body style="font-family:system-ui;max-width:560px;margin:60px auto;padding:0 20px;line-height:1.5">${body}</body>`
const html = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page(body)) }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  try {
    cors(req, res)
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
    if (url.pathname === '/health') { res.end('ok'); return }
    if (url.pathname.startsWith('/admin/')) return await adminApi(req, res, url)
    if (url.pathname === '/push/key') return json(res, 200, { key: (await vapid()).publicKey })
    if (url.pathname === '/fx' && req.method === 'GET') {
      const date = url.searchParams.get('date') || new Date().toISOString().slice(0, 10)
      try { return json(res, 200, await rates(date)) } catch (e) { return json(res, e.status || 500, { error: e.message }) }
    }
    // Saves this device for the signed-in user. Done here (not from the browser) so a device that was
    // used by another account before simply moves to the current one.
    if (url.pathname === '/push/subscribe' && req.method === 'POST') {
      const me = await userFromRequest(req)
      if (!me) return json(res, 401, { error: 'Yenidən daxil olun.' })
      const b = JSON.parse((await readBody(req, 1e4)) || '{}')
      if (!/^https:\/\//.test(String(b.endpoint ?? '')) || !b.p256dh || !b.auth) return json(res, 400, { error: 'Cihaz məlumatı natamamdır.' })
      await sb('push_subscriptions?on_conflict=endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth, user_agent: String(b.user_agent ?? '').slice(0, 200), user_id: me.id }) })
      return json(res, 200, { ok: true })
    }
    if (url.pathname === '/push/test' && req.method === 'POST') {
      const me = await userFromRequest(req)
      if (!me) return json(res, 401, { error: 'Yenidən daxil olun.' })
      const n = await notify({ title: 'Metafor', body: 'Bildirişlər işləyir ✓', url: `${env('APP_URL', 'https://app.metafor.az')}/` }, { userIds: [me.id] })
      return json(res, 200, { sent: n })
    }
    if (url.pathname === '/report' && req.method === 'POST') {
      const me = await userFromRequest(req)
      if (!me) return json(res, 401, { error: 'Yenidən daxil olun.' })
      const body = JSON.parse((await readBody(req, 1e4)) || '{}')
      if (!/^[0-9a-f-]{36}$/i.test(String(body.project_id ?? ''))) return json(res, 400, { error: 'Layihə seçilməyib.' })
      try { return json(res, 200, await runReport(body.project_id)) } catch (e) { log('report', e.message); return json(res, 500, { error: `Hesabat yaradılmadı: ${e.message.slice(0, 120)}` }) }
    }
    if (url.pathname.startsWith('/claude/')) return claudeApi(req, res, url)
    if (url.pathname === '/' || url.pathname === '/dropbox/connect') {
      const connected = !!(await getSecret('dropbox_refresh_token'))
      if (connected) return html(res, 200, '<h2>✅ Dropbox qoşulub</h2><p>Yeni sənədlər hər dəqiqə köçürülür.</p>')
      if (!SETUP_KEY || url.searchParams.get('key') !== SETUP_KEY) return html(res, 403, '<h2>Link etibarsızdır</h2>')
      const state = SETUP_KEY
      const auth = new URL(`${AUTH}/oauth2/authorize`)
      auth.search = new URLSearchParams({ client_id: APP_KEY, response_type: 'code', token_access_type: 'offline', redirect_uri: `${PUBLIC_URL}/dropbox/callback`, state }).toString()
      return html(res, 200, `<h2>Metafor-u Dropbox-a qoşun</h2><p>Metafor app-da yüklənən sənədlər bura köçürüləcək:<br><b>${ROOT}/&lt;layihə&gt;</b> və <b>${INBOX}</b>.</p>
        <p><a href="${auth}" style="display:inline-block;background:#13619b;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Dropbox-u qoş</a></p>`)
    }
    if (url.pathname === '/dropbox/callback') {
      if (!SETUP_KEY || url.searchParams.get('state') !== SETUP_KEY) return html(res, 403, '<h2>Link etibarsızdır</h2>')
      if (url.searchParams.get('error')) return html(res, 400, `<h2>Qoşulmadı</h2><p>${clean(url.searchParams.get('error_description') || url.searchParams.get('error'))}</p>`)
      const r = await fetch(`${API}/oauth2/token`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', client_id: APP_KEY, client_secret: APP_SECRET, redirect_uri: `${PUBLIC_URL}/dropbox/callback` }),
      })
      if (!r.ok) return html(res, 400, `<h2>Qoşulmadı</h2><p>Dropbox cavabı: ${r.status}. Yenidən cəhd edin.</p>`)
      const j = await r.json()
      if (!j.refresh_token) return html(res, 400, '<h2>Qoşulmadı</h2><p>Dropbox uzunmüddətli icazə vermədi.</p>')
      await setSecret('dropbox_refresh_token', j.refresh_token)
      resetDropboxToken()
      setTimeout(syncOnce, 1000)
      return html(res, 200, '<h2>✅ Dropbox qoşuldu</h2><p>Bu səhifəni bağlaya bilərsiniz. Sənədlər bir dəqiqə ərzində Dropbox-da görünməyə başlayacaq.</p>')
    }
    res.writeHead(404); res.end()
  } catch (e) { log('http error', e.message); if (!res.headersSent) json(res, 500, { error: 'Xəta baş verdi' }) }
})

if (process.env.NO_SERVER !== '1') {
  server.listen(Number(env('PORT', '3000')), () => log('listening', env('PORT', '3000')))
  if (process.env.NO_TIMERS !== '1') {
    setInterval(syncOnce, INTERVAL); setTimeout(syncOnce, 5000)
    const safe = (name, f) => () => f().catch((e) => log(name, 'error', e.message))
    // one-time wipe of test data runs before the migration that restarts the numbering
    setTimeout(safe('migrations', async () => { await wipeOnce(); return runMigrations() }), 2000)
    setInterval(safe('migrations', async () => { await wipeOnce(); return runMigrations() }), 10 * 60e3)
    setInterval(safe('backup', () => backupTick(async (r) => {
      if (!r.ok) { const admins = (await sb('profiles?role=eq.admin&active=is.true&select=id')).map((a) => a.id); await notify({ title: 'Metafor: ehtiyat nüsxə alınmadı', body: r.error, url: `${env('APP_URL', 'https://app.metafor.az')}/` }, { userIds: admins }).catch(() => {}) }
    })), 60e3)
    setInterval(safe('push', overBudgetTick), 60e3); setTimeout(safe('push', overBudgetTick), 15e3)
    setInterval(safe('reject-push', rejectTick), 60e3)
    setInterval(safe('upload-push', uploadTick), 60e3)
    setInterval(safe('reports', reportTick), 60e3)
  }
}
