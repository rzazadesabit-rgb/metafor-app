// Shared helpers for the Metafor server: config, Supabase REST, Dropbox, auth checks, HTTP utils.
export const env = (k, d) => process.env[k] ?? d
export const SB = env('SUPABASE_URL', '').replace(/\/$/, '')
export const KEY = env('SUPABASE_SERVICE_KEY', '')
export const APP_KEY = env('DROPBOX_APP_KEY', '')
export const APP_SECRET = env('DROPBOX_APP_SECRET', '')
export const API = env('DROPBOX_API', 'https://api.dropboxapi.com')
export const CONTENT = env('DROPBOX_CONTENT', 'https://content.dropboxapi.com')
export const AUTH = env('DROPBOX_AUTH', 'https://www.dropbox.com')
export const APP_URL = env('APP_URL', 'https://app.metafor.az').replace(/\/$/, '')

export const log = (...a) => console.log(new Date().toISOString(), ...a)
export const sbHeaders = { apikey: KEY, Authorization: `Bearer ${KEY}` }

export async function sb(path, init = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...sbHeaders, 'Content-Type': 'application/json', ...(init.headers || {}) } })
  if (!r.ok) { const e = new Error(`supabase ${r.status}: ${(await r.text()).slice(0, 300)}`); e.status = r.status; throw e }
  const t = await r.text()
  return t ? JSON.parse(t) : null
}

export async function getSecret(key) {
  const rows = await sb(`app_secrets?key=eq.${encodeURIComponent(key)}&select=value`)
  return rows[0]?.value ?? null
}
export async function setSecret(key, value) {
  await sb('app_secrets?on_conflict=key', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
  })
}
// Status rows the app can read (table system_status); ignored if the table doesn't exist yet.
export async function setStatus(key, value) {
  await sb('system_status?on_conflict=key', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
  }).catch((e) => log('status not saved', key, e.message))
}

// ---------------------------------------------------------------- Dropbox
let access = { token: null, until: 0 }
export function resetDropboxToken() { access = { token: null, until: 0 } }
export async function accessToken() {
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
const headerJson = (o) => JSON.stringify(o).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))

export async function dropboxUpload(path, bytes, mode = 'add') {
  const token = await accessToken()
  if (!token) throw new Error('Dropbox qoşulmayıb')
  const r = await fetch(`${CONTENT}/2/files/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': headerJson({ path, mode, autorename: mode === 'add', mute: true }),
    },
    body: bytes,
  })
  if (!r.ok) throw new Error(`dropbox upload ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return (await r.json()).path_display
}

// Dropbox RPC endpoint (JSON in, JSON out), e.g. dropboxRpc('files/list_folder', { path })
export async function dropboxRpc(endpoint, body) {
  const token = await accessToken()
  if (!token) throw new Error('Dropbox qoşulmayıb')
  const r = await fetch(`${API}/2/${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`dropbox ${endpoint} ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return r.json()
}

// ---------------------------------------------------------------- storage
export async function storageGet(bucket, path) {
  const r = await fetch(`${SB}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`, { headers: sbHeaders })
  if (!r.ok) throw new Error(`storage ${r.status}`)
  return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') || 'application/octet-stream' }
}

// ---------------------------------------------------------------- users
// Checks an app user's access token; returns their profile ({ id, role, active, full_name }) or null.
export async function userFromRequest(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '')
  if (!m) return null
  const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${m[1]}` } })
  if (!r.ok) return null
  const u = await r.json()
  const rows = await sb(`profiles?id=eq.${u.id}&select=id,role,active,full_name`)
  const p = rows[0]
  return p && p.active ? { ...p, email: u.email } : null
}

// ---------------------------------------------------------------- http
const ALLOWED_ORIGINS = new Set([APP_URL, 'https://app.metafor.az', 'https://5bvg4uolsyz632h0gvilr8bh.paas.atom15.com', 'http://localhost:5173', 'http://localhost:4199', ...env('EXTRA_ORIGINS', '').split(',').filter(Boolean)])
export function cors(req, res) {
  const o = req.headers.origin
  if (o && ALLOWED_ORIGINS.has(o)) {
    res.setHeader('Access-Control-Allow-Origin', o)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  }
}
export const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)) }
export const readBody = (req, max = 6e6) => new Promise((ok, bad) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > max) req.destroy() }); req.on('end', () => ok(b)); req.on('error', bad) })
export const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\\/:*?"<>|#%\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()

// Local time in Baku (UTC+4, no DST)
export function bakuNow() { const d = new Date(Date.now() + 4 * 3600e3); return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), minute: d.getUTCMinutes() } }
