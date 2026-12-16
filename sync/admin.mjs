// Admin actions the browser can't do with the public key: create employee logins and make
// one-time sign-in links (to set a password), shared by the admin over WhatsApp etc.
import crypto from 'node:crypto'
import { SB, KEY, APP_URL, sb, userFromRequest, json, readBody, log } from './common.mjs'
import { runBackup } from './backup.mjs'

const authAdmin = (path, init = {}) => fetch(`${SB}/auth/v1/admin/${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) } })

async function passwordLink(email) {
  const r = await authAdmin('generate_link', { method: 'POST', body: JSON.stringify({ type: 'recovery', email, redirect_to: `${APP_URL}/set-password` }) })
  if (!r.ok) throw new Error(`link ${r.status}: ${(await r.text()).slice(0, 200)}`)
  const j = await r.json()
  return j.action_link ?? j.properties?.action_link
}

export async function adminApi(req, res, url) {
  const me = await userFromRequest(req)
  if (!me) return json(res, 401, { error: 'Yenidən daxil olun.' })
  if (me.role !== 'admin') return json(res, 403, { error: 'Bunu yalnız admin edə bilər.' })
  const body = req.method === 'POST' ? JSON.parse((await readBody(req, 1e5)) || '{}') : {}

  if (url.pathname === '/admin/invite' && req.method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const fullName = String(body.full_name ?? '').trim().slice(0, 120)
    const role = body.role === 'admin' ? 'admin' : 'employee'
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(res, 400, { error: 'E-poçt düzgün deyil.' })
    if (!fullName) return json(res, 400, { error: 'Ad və soyad yazın.' })
    const r = await authAdmin('users', { method: 'POST', body: JSON.stringify({ email, email_confirm: true, password: crypto.randomBytes(24).toString('base64url'), user_metadata: { full_name: fullName } }) })
    if (!r.ok) {
      const t = await r.text()
      if (r.status === 422 || /already|exists|registered/i.test(t)) return json(res, 409, { error: 'Bu e-poçtla istifadəçi artıq var. Komanda siyahısında "Giriş linki" düyməsindən istifadə edin.' })
      throw new Error(`create user ${r.status}: ${t.slice(0, 200)}`)
    }
    const u = await r.json()
    const patch = { full_name: fullName, role, job_title: String(body.job_title ?? '').trim() || null, phone: String(body.phone ?? '').trim() || null }
    // the profile row is created by a trigger; retry briefly in case it isn't there yet
    for (let i = 0; i < 5; i++) {
      const rows = await sb(`profiles?id=eq.${u.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) })
      if (rows?.length) break
      await new Promise((ok) => setTimeout(ok, 300))
    }
    const link = await passwordLink(email)
    log('invited', email, 'by', me.email)
    return json(res, 200, { user_id: u.id, email, link })
  }

  if (url.pathname === '/admin/link' && req.method === 'POST') {
    const rows = await fetch(`${SB}/auth/v1/admin/users/${encodeURIComponent(String(body.user_id ?? ''))}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } })
    if (!rows.ok) return json(res, 404, { error: 'İstifadəçi tapılmadı.' })
    const u = await rows.json()
    return json(res, 200, { email: u.email, link: await passwordLink(u.email) })
  }

  if (url.pathname === '/admin/backup' && req.method === 'POST') {
    return json(res, 200, await runBackup())
  }
  return json(res, 404, { error: 'not found' })
}
