// Per-project Excel report in the project's Dropbox folder: "<code> hesabat.xlsx".
// Rebuilt every night (after REPORT_HOUR, Baku) and on demand from the project page ("İndi yenilə").
import { env, sb, setStatus, dropboxUpload, clean, bakuNow, log } from './common.mjs'
import { buildXlsx } from './xlsx.mjs'

const ROOT = env('DROPBOX_PROJECTS_ROOT', '/Fiyatlar/Metafor Layihələr').replace(/\/$/, '')
const REPORT_HOUR = Number(env('REPORT_HOUR', '4'))
const AZ = { Excluded: 'ƏDV xaric', Included: 'ƏDV daxil', 'No VAT': 'ƏDV-siz', Materials: 'Material', Labour: 'İşçilik', Transport: 'Nəqliyyat',
  Tools: 'Alətlər', 'Equipment rental': 'Avadanlıq icarəsi', Other: 'Digər', Payment: 'Ödəniş', Refund: 'Geri qaytarılan pul',
  Cash: 'Nağd', 'Bank transfer': 'Bank köçürməsi', 'Employee own money': 'İşçinin öz pulu', OK: 'Uyğun', 'Over budget': 'Büdcədən baha',
  'Not in budget': 'Büdcədə yoxdur', Return: 'Qaytarma', pcs: 'ədəd', set: 'dəst', pack: 'paket' }
const az = (v) => (v == null ? '' : AZ[v] ?? v)
const n = (v) => (v == null ? null : Number(v))
const r2 = (v) => Math.round(v * 100) / 100
const sumBy = (rows, k) => r2(rows.reduce((a, r) => a + (Number(r[k]) || 0), 0))

export const reportPath = (p) => `${ROOT}/${clean(`${p.code} - ${p.name}`)}/${clean(p.code)} hesabat.xlsx`

export async function buildReport(projectId) {
  const id = encodeURIComponent(projectId)
  const [proj] = await sb(`projects?id=eq.${id}&select=id,code,name,client,status`)
  if (!proj) throw new Error('Layihə tapılmadı')
  const [dash] = await sb(`project_dashboard?project_id=eq.${id}`)
  const lines = await sb(`purchase_lines_checked?project_id=eq.${id}&order=purchase_date.asc,purchase_no.asc&limit=20000`)
  const budget = await sb(`budget_items?project_id=eq.${id}&order=item_code.asc&limit=20000`)
  const alloc = await sb(`payment_allocations?project_id=eq.${id}&select=payment_id,amount&limit=20000`)
  const share = new Map(alloc.map((a) => [a.payment_id, Number(a.amount)]))
  const ids = [...share.keys()]; const pays = []
  for (let i = 0; i < ids.length; i += 100) pays.push(...await sb(`payments?id=in.(${ids.slice(i, i + 100).join(',')})&select=id,payment_no,payment_date,type,method,amount,note,cost_category,suppliers(name),purchases(purchase_no)`))
  pays.sort((a, b) => a.payment_date.localeCompare(b.payment_date) || String(a.payment_no).localeCompare(String(b.payment_no)))

  const d = dash || {}
  const money = (k) => r2(Number(d[k]) || 0)
  const summary = [
    ['Layihə', `${proj.code} - ${proj.name}`], ['Sifarişçi', proj.client || ''], ['Hesabat tarixi', new Date().toISOString().slice(0, 10)],
    ['', ''],
    ['Büdcə (ƏDV-siz)', money('budget_net')], ['Xərclənib (ƏDV-siz)', money('cost_net')], ['Xərclənib (ƏDV daxil)', money('cost_gross')],
    ['Qalıq büdcə (ƏDV-siz)', r2(money('budget_net') - money('cost_net'))], ['Büdcə aşımı (ƏDV-siz)', money('overrun_net')],
    ['', ''],
    ['Material (ƏDV-siz)', money('materials_net')], ['İşçilik (ƏDV-siz)', money('labour_net')], ['Nəqliyyat (ƏDV-siz)', money('transport_net')], ['Digər (ƏDV-siz)', money('other_net')],
    ['', ''],
    ['Nağd ödənilib', money('paid_cash')], ['Bank köçürməsi', money('paid_bank')], ['İşçilərin öz pulu', money('paid_employee')], ['Borc (ödənilməyib)', money('unpaid')],
  ].map(([k, v]) => ({ k, v }))

  const used = new Map()
  for (const l of lines) if (l.budget_item_id) {
    const u = used.get(l.budget_item_id) || { qty: 0, net: 0 }
    u.qty += Number(l.quantity) || 0; u.net += Number(l.net_total) || 0; used.set(l.budget_item_id, u)
  }
  const budgetRows = budget.map((b) => {
    const u = used.get(b.id) || { qty: 0, net: 0 }
    const plan = Number(b.quantity) * Number(b.unit_price)
    return { code: b.item_code, desc: b.description, unit: az(b.unit), qty: n(b.quantity), price: n(b.unit_price), plan: r2(plan),
      bqty: r2(u.qty), actual: r2(u.net), extra: r2(u.net - u.qty * Number(b.unit_price)), left: r2(plan - u.net) }
  })

  const lineRows = lines.map((l) => ({ ...l, category: az(l.category), unit: az(l.unit), vat_mode: az(l.vat_mode), budget_check: az(l.budget_check),
    quantity: n(l.quantity), net_unit_price: n(l.net_unit_price), net_total: n(l.net_total), vat_amount: n(l.vat_amount), gross_total: n(l.gross_total),
    budget_unit_price: n(l.budget_unit_price), price_diff_pct: n(l.price_diff_pct) }))
  const payRows = pays.map((p) => ({ payment_no: p.payment_no, payment_date: p.payment_date, type: az(p.type), method: az(p.method),
    supplier: p.suppliers?.name || '', purchase_no: p.purchases?.purchase_no || '', cost: az(p.cost_category), amount: n(p.amount), share: share.get(p.id), note: p.note || '' }))

  return { proj, bytes: buildXlsx([
    { name: 'Xülasə', columns: [{ header: 'Göstərici', key: 'k', width: 30 }, { header: 'Dəyər (AZN)', key: 'v', width: 40, fmt: 'money' }], rows: summary },
    { name: 'Alışlar', columns: [
      { header: 'Alış №', key: 'purchase_no', width: 11 }, { header: 'Tarix', key: 'purchase_date', fmt: 'date', width: 11 },
      { header: 'Təchizatçı', key: 'supplier_name', width: 24 }, { header: 'Sənəd №', key: 'document_no', width: 13 },
      { header: 'Mal kodu', key: 'budget_item_code', width: 14 }, { header: 'Malın adı', key: 'description', width: 36 },
      { header: 'Xərc növü', key: 'category', width: 12 }, { header: 'Vahid', key: 'unit', width: 7 }, { header: 'Miqdar', key: 'quantity', width: 9 },
      { header: 'ƏDV-siz vahid qiymət', key: 'net_unit_price', fmt: 'money' }, { header: 'ƏDV-siz cəm', key: 'net_total', fmt: 'money' },
      { header: 'ƏDV', key: 'vat_amount', fmt: 'money', width: 11 }, { header: 'Cəmi ƏDV daxil', key: 'gross_total', fmt: 'money' },
      { header: 'Büdcə vahid qiyməti', key: 'budget_unit_price', fmt: 'money' }, { header: 'Büdcədən fərq', key: 'price_diff_pct', fmt: 'pct', width: 11 },
      { header: 'Büdcə yoxlaması', key: 'budget_check', width: 15 }, { header: 'Qeyd edən', key: 'recorded_by_name', width: 16 },
    ], rows: lineRows, totals: { purchase_no: 'Cəmi', net_total: sumBy(lineRows, 'net_total'), vat_amount: sumBy(lineRows, 'vat_amount'), gross_total: sumBy(lineRows, 'gross_total') } },
    { name: 'Ödənişlər', columns: [
      { header: 'Ödəniş №', key: 'payment_no', width: 11 }, { header: 'Tarix', key: 'payment_date', fmt: 'date', width: 11 }, { header: 'Növ', key: 'type', width: 14 },
      { header: 'Üsul', key: 'method', width: 16 }, { header: 'Təchizatçı', key: 'supplier', width: 24 }, { header: 'Alış №', key: 'purchase_no', width: 11 },
      { header: 'Birbaşa xərc', key: 'cost', width: 12 }, { header: 'Ödənişin məbləği', key: 'amount', fmt: 'money' },
      { header: 'Bu layihəyə düşən', key: 'share', fmt: 'money' }, { header: 'Qeyd', key: 'note', width: 36 },
    ], rows: payRows, totals: { payment_no: 'Cəmi', share: sumBy(payRows, 'share') } },
    { name: 'Büdcə', columns: [
      { header: 'Mal kodu', key: 'code', width: 14 }, { header: 'Malın adı', key: 'desc', width: 40 }, { header: 'Vahid', key: 'unit', width: 7 },
      { header: 'Plan miqdar', key: 'qty', width: 10 }, { header: 'Plan vahid qiymət', key: 'price', fmt: 'money' }, { header: 'Plan cəm', key: 'plan', fmt: 'money' },
      { header: 'Alınan miqdar', key: 'bqty', width: 10 }, { header: 'Faktiki cəm', key: 'actual', fmt: 'money' },
      { header: 'Bahalıq fərqi', key: 'extra', fmt: 'money' }, { header: 'Qalıq', key: 'left', fmt: 'money' },
    ], rows: budgetRows, totals: { code: 'Cəmi', plan: sumBy(budgetRows, 'plan'), actual: sumBy(budgetRows, 'actual'), extra: sumBy(budgetRows, 'extra'), left: sumBy(budgetRows, 'left') } },
  ]) }
}

export async function runReport(projectId) {
  const { proj, bytes } = await buildReport(projectId)
  const path = reportPath(proj)
  await dropboxUpload(path, bytes, 'overwrite')
  const value = { at: new Date().toISOString(), path }
  await setStatus(`report:${proj.id}`, value)
  return value
}

// Called every minute: once a night after REPORT_HOUR (Baku), rebuild every project's report.
let busy = false; let lastTry = 0
export async function reportTick() {
  if (busy) return
  const now = bakuNow()
  if (now.hour < REPORT_HOUR) return
  const rows = await sb('system_status?key=eq.reports&select=value').catch(() => [])
  if (rows[0]?.value?.date === now.date) return
  if (Date.now() - lastTry < 3600e3) return
  busy = true; lastTry = Date.now()
  try {
    const projects = await sb('projects?select=id,code&order=code.asc')
    let ok = 0; const failed = []
    for (const p of projects) {
      try { await runReport(p.id); ok++ } catch (e) { failed.push(p.code); log('report', p.code, e.message) }
    }
    if (!failed.length) await setStatus('reports', { date: now.date, ok })
    log('reports', ok, 'ok', failed.length, 'failed')
  } finally { busy = false }
}
