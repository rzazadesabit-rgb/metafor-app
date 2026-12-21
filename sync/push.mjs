// Web push: sends phone/browser notifications when a confirmed purchase has items above budget.
import * as webpush from 'web-push'
import { env, log, sb, getSecret, setSecret, APP_URL } from './common.mjs'

let ready = null
export async function vapid() {
  if (ready) return ready
  let keys = await getSecret('vapid_keys')
  // app_secrets.value is a text column, so the keys come back as a JSON string
  if (typeof keys === 'string') { try { keys = JSON.parse(keys) } catch { keys = null } }
  if (keys && (!keys.publicKey || !keys.privateKey)) keys = null
  if (!keys) { keys = webpush.generateVAPIDKeys(); await setSecret('vapid_keys', JSON.stringify(keys)) }
  webpush.setVapidDetails(env('VAPID_SUBJECT', 'mailto:app@metafor.az'), keys.publicKey, keys.privateKey)
  ready = keys
  return keys
}

// Send one notification to the given users (or everyone). Removes subscriptions that no longer exist.
export async function notify(payload, { userIds = null } = {}) {
  await vapid()
  let q = 'push_subscriptions?select=id,user_id,endpoint,p256dh,auth'
  if (userIds) q += `&user_id=in.(${userIds.join(',')})`
  const subs = await sb(q)
  let sent = 0
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 24 * 3600, urgency: 'high' })
      sent++
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await sb(`push_subscriptions?id=eq.${s.id}`, { method: 'DELETE' }).catch(() => {})
      else log('push failed', e.statusCode, String(e.body || e.message).slice(0, 200))
    }
  }
  return sent
}

const money = (n) => Number(n).toFixed(2)

// Every minute: new over-budget lines since the last check -> one notification per purchase.
export async function overBudgetTick() {
  let since = await getSecret('push_last_line_at')
  if (!since) { await setSecret('push_last_line_at', new Date().toISOString()); return }
  const rows = await sb(`purchase_lines_checked?created_at=gt.${encodeURIComponent(since)}&order=created_at.asc&limit=500` +
    '&select=id,purchase_id,purchase_no,project_code,description,unit,net_unit_price,budget_unit_price,price_diff_pct,quantity,supplier_name,budget_check,created_at,recorded_by_name')
  if (!rows.length) return
  const over = rows.filter((r) => r.budget_check === 'Over budget')
  const byPurchase = new Map()
  for (const r of over) { if (!byPurchase.has(r.purchase_id)) byPurchase.set(r.purchase_id, []); byPurchase.get(r.purchase_id).push(r) }
  for (const [pid, lines] of byPurchase) {
    const f = lines[0]
    const extra = lines.reduce((s, l) => s + (Number(l.net_unit_price) - Number(l.budget_unit_price)) * Number(l.quantity), 0)
    const body = lines.length === 1
      ? `${f.description}: ${money(f.net_unit_price)} AZN/${f.unit} (büdcə ${money(f.budget_unit_price)}, +${Math.round(f.price_diff_pct * 100)}%). Artıq xərc ${money(extra)} AZN.`
      : `${lines.length} mal büdcədən baha alınıb, artıq xərc ${money(extra)} AZN. İlki: ${f.description} +${Math.round(f.price_diff_pct * 100)}%.`
    const n = await notify({ title: `⚠️ Büdcədən baha · ${f.project_code}`, body: `${body}${f.supplier_name ? ` (${f.supplier_name})` : ''}`, url: `${APP_URL}/purchases/${pid}`, tag: `over-${pid}` }, { userIds: await optedIn('notify_over_budget') })
    log('over-budget push', f.purchase_no, lines.length, 'lines ->', n, 'devices')
  }
  await setSecret('push_last_line_at', rows.at(-1).created_at)
}

// Tell the uploader when an admin sends their upload back.
export async function rejectTick() {
  let since = await getSecret('push_last_reject_at')
  if (!since) { await setSecret('push_last_reject_at', new Date().toISOString()); return }
  const rows = await sb(`purchases?status=eq.rejected&rejected_at=gt.${encodeURIComponent(since)}&order=rejected_at.asc&limit=50` +
    '&select=id,purchase_no,recorded_by,reject_reason,rejected_at,projects:draft_project_id(code)')
  for (const r of rows) {
    const n = await notify({ title: `↩️ Sənəd geri qaytarıldı · ${r.purchase_no}`, body: r.reject_reason || 'Admin sənədi geri qaytardı.', url: `${APP_URL}/pending`, tag: `reject-${r.id}` }, { userIds: [r.recorded_by] })
    log('reject push', r.purchase_no, '->', n, 'devices')
  }
  if (rows.length) await setSecret('push_last_reject_at', rows.at(-1).rejected_at)
}

// People who keep a notification type switched on (Profilim → Bildirişlər).
async function optedIn(column, except = null) {
  const rows = await sb(`profiles?active=is.true&${column}=is.true&select=id`)
  return rows.map((r) => r.id).filter((id) => id !== except)
}

// A new invoice/receipt was uploaded or recorded: tell everyone who wants to know (not the uploader).
export async function uploadTick() {
  let since = await getSecret('push_last_upload_at')
  if (!since) { await setSecret('push_last_upload_at', new Date().toISOString()); return }
  const settled = new Date(Date.now() - 30e3).toISOString()   // give the app time to attach the files
  const rows = await sb(`purchases?created_at=gt.${encodeURIComponent(since)}&created_at=lt.${encodeURIComponent(settled)}&order=created_at.asc&limit=50` +
    '&select=id,purchase_no,status,created_at,recorded_by,profiles:recorded_by(full_name),projects:draft_project_id(code),documents(id)')
  for (const r of rows) {
    if (r.status === 'confirmed' && !r.documents?.length) continue   // typed in by hand, no document
    const ids = await optedIn('notify_uploads', r.recorded_by)
    if (!ids.length) continue
    const who = r.profiles?.full_name || 'Kimsə'
    const where = r.projects?.code ? ` (${r.projects.code})` : ''
    const n = await notify({ title: `📄 Yeni sənəd · ${r.purchase_no}`, body: `${who} yeni faktura yüklədi${where}.`,
      url: r.status === 'confirmed' ? `${APP_URL}/purchases/${r.id}` : `${APP_URL}/pending`, tag: `upload-${r.id}` }, { userIds: ids })
    log('upload push', r.purchase_no, '->', n, 'devices')
  }
  if (rows.length) await setSecret('push_last_upload_at', rows.at(-1).created_at)
}
