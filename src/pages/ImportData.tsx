import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { readWorkbook, toISODate, type SheetRows } from '../lib/excel'
import { CATEGORIES, PAYMENT_METHODS, PAYMENT_TYPES } from '../lib/types'
import { azError } from '../lib/labels'

const s = (v: unknown) => (v == null ? '' : String(v).trim())
const n = (v: unknown) => (v == null || v === '' ? NaN : Number(v))

// Imports the "Metafor_Expense_Template.xlsx" workbook (Projects, Suppliers, Budget, Purchases, Payments sheets).
export default function ImportData() {
  const { isAdmin, profiles, me, reload } = useData()
  const [wb, setWb] = useState<SheetRows | null>(null)
  const [log, setLog] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  if (!isAdmin) return <p>Məlumatları yalnız admin idxal edə bilər.</p>

  const add = (m: string) => setLog((l) => [...l, m])

  async function run() {
    if (!wb) return
    setBusy(true); setLog([])
    try {
      // Projects
      const projects = (wb['Projects'] ?? []).filter((r) => s(r['Project Code'])).map((r) => ({
        code: s(r['Project Code']), name: s(r['Project Name']) || s(r['Project Code']), client: s(r['Client']) || null,
        status: ['Active', 'On hold', 'Completed'].includes(s(r['Status'])) ? s(r['Status']) : 'Active' }))
      if (projects.length) { const { error } = await supabase.from('projects').upsert(projects, { onConflict: 'code' }); if (error) throw error }
      add(`Layihələr: ${projects.length}`)
      const { data: pr } = await supabase.from('projects').select('id, code')
      const projByCode = new Map((pr ?? []).map((p) => [p.code, p.id]))

      // Suppliers (names from the Suppliers sheet plus any used in Purchases/Payments)
      const supRows = new Map<string, { name: string; vat_no: string | null; phone: string | null }>()
      for (const r of wb['Suppliers'] ?? []) if (s(r['Supplier Name'])) supRows.set(s(r['Supplier Name']), { name: s(r['Supplier Name']), vat_no: s(r['VAT No (VOEN)']) || null, phone: s(r['Phone']) || null })
      for (const r of [...(wb['Purchases'] ?? []), ...(wb['Payments'] ?? [])]) if (s(r['Supplier']) && !supRows.has(s(r['Supplier']))) supRows.set(s(r['Supplier']), { name: s(r['Supplier']), vat_no: null, phone: null })
      if (supRows.size) { const { error } = await supabase.from('suppliers').upsert([...supRows.values()], { onConflict: 'name' }); if (error) throw error }
      add(`Təchizatçılar: ${supRows.size}`)
      const { data: su } = await supabase.from('suppliers').select('id, name')
      const supByName = new Map((su ?? []).map((x) => [x.name, x.id]))

      // Budget
      const budget = (wb['Budget'] ?? []).filter((r) => projByCode.has(s(r['Project Code'])) && s(r['Item Code'])).map((r) => ({
        project_id: projByCode.get(s(r['Project Code'])), item_code: s(r['Item Code']), description: s(r['Item Description']) || s(r['Item Code']),
        unit: s(r['Unit']) || 'ədəd', quantity: n(r['Budget Qty']) || 0,
        unit_price: n(Object.entries(r).find(([k]) => k.startsWith('Budget Unit Price'))?.[1]) || 0 }))
      if (budget.length) { const { error } = await supabase.from('budget_items').upsert(budget, { onConflict: 'project_id,item_code' }); if (error) throw error }
      add(`Büdcə maddələri: ${budget.length}`)
      const { data: bu } = await supabase.from('budget_items').select('id, project_id, item_code')
      const budgetKey = new Map((bu ?? []).map((b) => [`${b.project_id}|${b.item_code}`, b.id]))

      const profByName = new Map(profiles.map((p) => [p.full_name.toLowerCase(), p.id]))

      // Purchases grouped by Purchase No
      const groups = new Map<string, Record<string, unknown>[]>()
      for (const r of wb['Purchases'] ?? []) {
        if (!s(r['Purchase No']) || !s(r['Project Code'])) continue
        const k = s(r['Purchase No']); groups.set(k, [...(groups.get(k) ?? []), r])
      }
      const purchaseIdByOldNo = new Map<string, string>()
      let lineCount = 0
      const skipped: string[] = []
      for (const [oldNo, rows] of groups) {
        const h = rows[0]
        const missing = rows.find((r) => !projByCode.has(s(r['Project Code'])))
        if (missing) { skipped.push(`${oldNo} (naməlum layihə ${s(missing['Project Code'])})`); continue }
        const { data: p, error } = await supabase.from('purchases').insert({
          purchase_date: toISODate(h['Date']) ?? new Date().toISOString().slice(0, 10), supplier_id: supByName.get(s(h['Supplier'])) ?? null,
          document_no: s(h['Document No']) || null, note: `Exceldən idxal edilib (${oldNo})`,
          recorded_by: profByName.get(s(h['Recorded By']).toLowerCase()) ?? me!.id,
        }).select().single()
        if (error) throw error
        purchaseIdByOldNo.set(oldNo, p.id)
        const lines = rows.map((r) => {
          const pid = projByCode.get(s(r['Project Code']))!
          const vatMode = ['Included', 'Excluded', 'No VAT'].includes(s(r['VAT Mode'])) ? s(r['VAT Mode']) : 'Excluded'
          const rate = n(r['VAT Rate'])
          return {
            purchase_id: p.id, project_id: pid, budget_item_id: budgetKey.get(`${pid}|${s(r['Item Code (from Budget)'])}`) ?? null,
            description: s(r['Item Description']) || '(adsız)', brand: s(r['Brand']) || null,
            category: (CATEGORIES as readonly string[]).includes(s(r['Category'])) ? s(r['Category']) : 'Other',
            unit: s(r['Unit']) || 'ədəd', quantity: n(r['Qty']) || 0, doc_unit_price: n(r['Unit Price on Document (AZN)']) || 0,
            vat_mode: vatMode, vat_rate: isNaN(rate) ? 0.18 : rate > 1 ? rate / 100 : rate,
          }
        })
        const { error: e2 } = await supabase.from('purchase_lines').insert(lines)
        if (e2) throw e2
        lineCount += lines.length
      }
      add(`Alışlar: ${purchaseIdByOldNo.size} (${lineCount} mal)${skipped.length ? ` · ötürüldü: ${skipped.join(', ')}` : ''}`)

      // Payments
      const pays = (wb['Payments'] ?? []).filter((r) => n(r['Amount (AZN)']) > 0 && (PAYMENT_TYPES as readonly string[]).includes(s(r['Type']))).map((r) => {
        const type = s(r['Type'])
        const method = (PAYMENT_METHODS as readonly string[]).includes(s(r['Method'])) ? s(r['Method']) : 'Cash'
        return {
          payment_date: toISODate(r['Date']) ?? new Date().toISOString().slice(0, 10), type,
          method: type === 'Reimbursement' && method === 'Employee own money' ? 'Cash' : method,
          amount: n(r['Amount (AZN)']), supplier_id: type === 'Reimbursement' ? null : supByName.get(s(r['Supplier'])) ?? null,
          purchase_id: purchaseIdByOldNo.get(s(r['Purchase No'])) ?? null, project_id: projByCode.get(s(r['Project Code'])) ?? null,
          employee_id: profByName.get(s(r['Employee']).toLowerCase()) ?? null,
          note: [s(r['Note']), s(r['Payment No']) ? `İdxal edilib (${s(r['Payment No'])})` : ''].filter(Boolean).join(' · ') || null,
        }
      })
      const bad = pays.filter((p) => (p.type !== 'Reimbursement' && !p.supplier_id) || ((p.type === 'Reimbursement' || p.method === 'Employee own money') && !p.employee_id))
      const good = pays.filter((p) => !bad.includes(p))
      if (good.length) { const { error } = await supabase.from('payments').insert(good); if (error) throw error }
      add(`Ödənişlər: ${good.length}${bad.length ? ` · ${bad.length} ötürüldü (təchizatçı yoxdur və ya işçinin adı Komanda səhifəsində tapılmadı)` : ''}`)
      add('Hazırdır.')
      reload()
    } catch (e) { add('Xəta: ' + azError(e)) }
    setBusy(false)
  }

  return (
    <div>
      <h1>Exceldən idxal</h1>
      <div className="card">
        <p>Doldurulmuş <strong>Metafor_Expense_Template.xlsx</strong> faylını yükləyin. Layihələr, təchizatçılar və büdcə maddələri kod/ad üzrə tutuşdurulub yenilənir; alışlar və ödənişlər yeni qeyd kimi əlavə olunur.</p>
        <p className="muted">Fayldakı işçi adları Komanda səhifəsindəki adlarla eyni olmalıdır. Hər faylı bir dəfə idxal edin; iki dəfə etsəniz, alışlar iki dəfə əlavə olunar.</p>
        <input type="file" accept=".xlsx" onChange={async (e) => { const f = e.target.files?.[0]; setLog([]); setWb(null); if (!f) return; try { setWb(await readWorkbook(f)) } catch (x) { setLog(['Xəta: fayl oxuna bilmədi (' + azError(x) + ')']) } }} />
        {wb && <p className="muted">Tapıldı: {Object.entries(wb).map(([k, v]) => `${k} (${v.length} sətir)`).join(', ')}</p>}
        <button disabled={!wb || busy} onClick={run}>{busy ? 'İdxal edilir…' : 'İdxal et'}</button>
        {log.length > 0 && <ul>{log.map((l, i) => <li key={i} className={l.startsWith('Xəta') ? 'error' : ''}>{l}</li>)}</ul>}
      </div>
    </div>
  )
}
