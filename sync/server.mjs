// Metafor -> Dropbox sync.
// Every minute: find documents not yet copied, download them from Supabase storage and
// upload them to Dropbox twice:
//   1. <DROPBOX_PROJECTS_ROOT>/<project code> - <project name>/<date>_<supplier>_<doc no>.<ext>
//   2. <DROPBOX_INBOX>/<same file name>   (the price-database app picks it up from there)
// Also serves a one-time "Connect Dropbox" page (OAuth, offline access).
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, DROPBOX_APP_KEY, DROPBOX_APP_SECRET, PUBLIC_URL,
//      SETUP_KEY (protects the connect page), DROPBOX_PROJECTS_ROOT, DROPBOX_INBOX,
//      optional DROPBOX_API / DROPBOX_CONTENT / DROPBOX_AUTH (base URLs, for tests), INTERVAL_SECONDS.
import http from 'node:http'

const env = (k, d) => process.env[k] ?? d
const SB = env('SUPABASE_URL', '').replace(/\/$/, '')
const KEY = env('SUPABASE_SERVICE_KEY', '')
const APP_KEY = env('DROPBOX_APP_KEY', '')
const APP_SECRET = env('DROPBOX_APP_SECRET', '')
const PUBLIC_URL = env('PUBLIC_URL', '').replace(/\/$/, '')
const SETUP_KEY = env('SETUP_KEY', '')
const ROOT = env('DROPBOX_PROJECTS_ROOT', '/Fiyatlar/Metafor Layihələr').replace(/\/$/, '')
const INBOX = env('DROPBOX_INBOX', '/Fiyatlar/Claude Qiymət bazası/Gelen_teklifler').replace(/\/$/, '')
const API = env('DROPBOX_API', 'https://api.dropboxapi.com')
const CONTENT = env('DROPBOX_CONTENT', 'https://content.dropboxapi.com')
const AUTH = env('DROPBOX_AUTH', 'https://www.dropbox.com')
const INTERVAL = Number(env('INTERVAL_SECONDS', '60')) * 1000
const MAX_ATTEMPTS = 5
const CLAUDE_KEY = env('CLAUDE_KEY', '')

const log = (...a) => console.log(new Date().toISOString(), ...a)
const sbHeaders = { apikey: KEY, Authorization: `Bearer ${KEY}` }

async function sb(path, init = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...sbHeaders, 'Content-Type': 'application/json', ...(init.headers || {}) } })
  if (!r.ok) throw new Error(`supabase ${r.status}: ${(await r.text()).slice(0, 300)}`)
  const t = await r.text()
  return t ? JSON.parse(t) : null
}

async function getSecret(key) {
  const rows = await sb(`app_secrets?key=eq.${encodeURIComponent(key)}&select=value`)
  return rows[0]?.value ?? null
}
async function setSecret(key, value) {
  await sb('app_secrets?on_conflict=key', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
  })
}

// ---------------------------------------------------------------- Dropbox
let access = { token: null, until: 0 }
async function accessToken() {
  if (access.token && Date.now() < access.until) return access.token
  const refresh = await getSecret('dropbox_refresh_token')
  if (!refresh) return null
  const r = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: APP_KEY, client_secret: APP_SECRET }),
  })
  if (!r.ok) throw new Error(`dropbox token ${r.status}: ${(await r.text()).slice(0, 200)}`)
  const j = await r.json()
  access = { token: j.access_token, until: Date.now() + (j.expires_in - 300) * 1000 }
  return access.token
}

// HTTP headers must be ASCII: escape everything else as \uXXXX (Dropbox's documented rule)
const headerJson = (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))

async function dropboxUpload(path, bytes) {
  const token = await accessToken()
  const r = await fetch(`${CONTENT}/2/files/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': headerJson({ path, mode: 'add', autorename: true, mute: true }),
    },
    body: bytes,
  })
  if (!r.ok) throw new Error(`dropbox upload ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return (await r.json()).path_display
}

// ---------------------------------------------------------------- naming
const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\\/:*?"<>|#%\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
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
        const r = await fetch(`${SB}/storage/v1/object/documents/${d.storage_path.split('/').map(encodeURIComponent).join('/')}`, { headers: sbHeaders })
        if (!r.ok) throw new Error(`storage ${r.status}`)
        const bytes = new Uint8Array(await r.arrayBuffer())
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
const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)) }
const readBody = (req) => new Promise((ok, bad) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 2e6) req.destroy() }); req.on('end', () => ok(b)); req.on('error', bad) })
const num = (v) => { if (v == null || v === '') return null; const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null }

export function cleanDraft(d) {
  const str = (v, n = 300) => (v == null ? null : String(v).trim().slice(0, n) || null)
  const vat = ['Included', 'Excluded', 'No VAT'].includes(d?.vat_mode) ? d.vat_mode : null
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d?.date ?? '')) ? d.date : null
  const lines = (Array.isArray(d?.lines) ? d.lines : []).slice(0, 200).map((l) => ({
    description: str(l?.description, 300) ?? '', brand: str(l?.brand, 100), unit: str(l?.unit, 20) ?? 'ədəd',
    quantity: num(l?.quantity) ?? 0, unit_price: num(l?.unit_price) ?? 0, unsure: !!l?.unsure,
  })).filter((l) => l.description)
  return {
    date, document_no: str(d?.document_no, 60), supplier_name: str(d?.supplier_name, 150), supplier_vat_no: str(d?.supplier_vat_no, 20),
    vat_mode: vat, vat_rate: num(d?.vat_rate), doc_total: num(d?.doc_total), net_total: num(d?.net_total),
    paid_hint: str(d?.paid_hint, 100), notes: str(d?.notes, 1000), unsure_fields: Array.isArray(d?.unsure_fields) ? d.unsure_fields.map(String).slice(0, 20) : [], lines,
  }
}

async function claudeApi(req, res, url) {
  if (!CLAUDE_KEY || req.headers['x-claude-key'] !== CLAUDE_KEY) return json(res, 403, { error: 'forbidden' })
  if (req.method === 'GET' && url.pathname === '/claude/pending') {
    const rows = await sb('purchases?status=eq.reading&order=created_at.asc&limit=20' +
      '&select=id,purchase_no,created_at,draft_project_id,projects:draft_project_id(code,name),documents(id,file_name)')
    const suppliers = await sb('suppliers?select=name,vat_no&order=name')
    return json(res, 200, {
      purchases: rows.map((p) => ({ purchase_id: p.id, purchase_no: p.purchase_no, project: p.projects ? `${p.projects.code} - ${p.projects.name}` : null,
        files: (p.documents || []).map((d) => ({ name: d.file_name, url: `${PUBLIC_URL}/claude/file/${d.id}` })) })),
      known_suppliers: suppliers,
    })
  }
  const fm = url.pathname.match(/^\/claude\/file\/([0-9a-f-]{36})$/)
  if (req.method === 'GET' && fm) {
    const [d] = await sb(`documents?id=eq.${fm[1]}&select=storage_path,file_name`)
    if (!d) return json(res, 404, { error: 'not found' })
    const r = await fetch(`${SB}/storage/v1/object/documents/${d.storage_path.split('/').map(encodeURIComponent).join('/')}`, { headers: sbHeaders })
    if (!r.ok) return json(res, 502, { error: `storage ${r.status}` })
    res.writeHead(200, { 'Content-Type': r.headers.get('content-type') || 'application/octet-stream' })
    res.end(Buffer.from(await r.arrayBuffer())); return
  }
  if (req.method === 'POST' && url.pathname === '/claude/result') {
    let body; try { body = JSON.parse(await readBody(req)) } catch { return json(res, 400, { error: 'invalid json' }) }
    if (!/^[0-9a-f-]{36}$/.test(String(body.purchase_id))) return json(res, 400, { error: 'purchase_id required' })
    const patch = body.error
      ? { status: 'review', ai_error: String(body.error).slice(0, 500), ai_read_at: new Date().toISOString(), draft: { lines: [] } }
      : { status: 'review', ai_error: null, ai_read_at: new Date().toISOString(), draft: cleanDraft(body.draft) }
    const out = await sb(`purchases?id=eq.${body.purchase_id}&status=eq.reading`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) })
    if (!out?.length) return json(res, 409, { error: 'not waiting to be read' })
    log('claude read', out[0].purchase_no, body.error ? `error: ${body.error}` : `${patch.draft.lines.length} lines`)
    return json(res, 200, { ok: true, purchase_no: out[0].purchase_no, lines: patch.draft.lines.length })
  }
  return json(res, 404, { error: 'not found' })
}

// ---------------------------------------------------------------- connect page
const page = (body) => `<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Metafor Dropbox</title>
<body style="font-family:system-ui;max-width:560px;margin:60px auto;padding:0 20px;line-height:1.5">${body}</body>`
const html = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page(body)) }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  try {
    if (url.pathname === '/health') { res.end('ok'); return }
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
      access = { token: null, until: 0 }
      setTimeout(syncOnce, 1000)
      return html(res, 200, '<h2>✅ Dropbox qoşuldu</h2><p>Bu səhifəni bağlaya bilərsiniz. Sənədlər bir dəqiqə ərzində Dropbox-da görünməyə başlayacaq.</p>')
    }
    res.writeHead(404); res.end()
  } catch (e) { log('http error', e.message); html(res, 500, '<h2>Xəta baş verdi</h2>') }
})

if (process.env.NO_SERVER !== '1') {
  server.listen(Number(env('PORT', '3000')), () => log('listening', env('PORT', '3000')))
  setInterval(syncOnce, INTERVAL); setTimeout(syncOnce, 5000)
}
