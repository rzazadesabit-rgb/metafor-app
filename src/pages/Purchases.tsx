import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { LineChecked } from '../lib/types'
import { CATEGORIES } from '../lib/types'
import { azn, fmtDate, pct } from '../lib/format'
import { exportRows } from '../lib/excel'

export function CheckPill({ s }: { s: string }) {
  if (s === 'Over budget') return <span className="pill over">Over budget</span>
  if (s === 'Not in budget') return <span className="pill notin">Not in budget</span>
  if (s === 'Return') return <span className="pill grey">Return</span>
  return <span className="pill ok">OK</span>
}

export default function Purchases() {
  const { projects, suppliers, profiles } = useData()
  const [rows, setRows] = useState<LineChecked[]>([])
  const [loading, setLoading] = useState(true)
  const [f, setF] = useState({ project: '', supplier: '', employee: '', category: '', check: '', from: '', to: '', q: '' })

  useEffect(() => {
    let q = supabase.from('purchase_lines_checked').select('*').order('purchase_date', { ascending: false }).order('purchase_no', { ascending: false }).limit(5000)
    if (f.project) q = q.eq('project_id', f.project)
    if (f.supplier) q = q.eq('supplier_id', f.supplier)
    if (f.employee) q = q.eq('recorded_by', f.employee)
    if (f.category) q = q.eq('category', f.category)
    if (f.check) q = q.eq('budget_check', f.check)
    if (f.from) q = q.gte('purchase_date', f.from)
    if (f.to) q = q.lte('purchase_date', f.to)
    setLoading(true)
    q.then(({ data }) => { setRows((data as LineChecked[]) ?? []); setLoading(false) })
  }, [f.project, f.supplier, f.employee, f.category, f.check, f.from, f.to])

  const shown = useMemo(() => {
    const q = f.q.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) => [r.description, r.brand, r.purchase_no, r.document_no, r.supplier_name].some((x) => x?.toLowerCase().includes(q)))
  }, [rows, f.q])

  const tot = shown.reduce((a, r) => ({ net: a.net + Number(r.net_total), vat: a.vat + Number(r.vat_amount), gross: a.gross + Number(r.gross_total) }), { net: 0, vat: 0, gross: 0 })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })

  function exportXlsx() {
    exportRows(`metafor-purchases-${new Date().toISOString().slice(0, 10)}.xlsx`, 'Purchases', [
      { header: 'Purchase No', key: 'purchase_no', width: 12 }, { header: 'Date', key: 'date', width: 12 },
      { header: 'Supplier', key: 'supplier_name', width: 26 }, { header: 'Document No', key: 'document_no', width: 14 },
      { header: 'Project Code', key: 'project_code', width: 12 }, { header: 'Item Code', key: 'budget_item_code', width: 16 },
      { header: 'Item Description', key: 'description', width: 34 }, { header: 'Brand', key: 'brand', width: 14 },
      { header: 'Category', key: 'category', width: 14 }, { header: 'Unit', key: 'unit', width: 7 },
      { header: 'Qty', key: 'quantity', width: 9 }, { header: 'Unit Price on Document (AZN)', key: 'doc_unit_price', numFmt: '#,##0.00' },
      { header: 'VAT Mode', key: 'vat_mode', width: 11 }, { header: 'VAT Rate', key: 'vat_rate', numFmt: '0%', width: 9 },
      { header: 'Net Unit Price (AZN)', key: 'net_unit_price', numFmt: '#,##0.00' }, { header: 'Net Total (AZN)', key: 'net_total', numFmt: '#,##0.00' },
      { header: 'VAT (AZN)', key: 'vat_amount', numFmt: '#,##0.00' }, { header: 'Gross Total (AZN)', key: 'gross_total', numFmt: '#,##0.00' },
      { header: 'Budget Unit Price (AZN)', key: 'budget_unit_price', numFmt: '#,##0.00' }, { header: 'Price Diff vs Budget', key: 'price_diff_pct', numFmt: '0.0%' },
      { header: 'Budget Check', key: 'budget_check', width: 14 }, { header: 'Recorded By', key: 'recorded_by_name', width: 18 },
    ], shown.map((r) => ({ ...r, date: r.purchase_date ? new Date(r.purchase_date) : null,
      ...Object.fromEntries(['quantity', 'doc_unit_price', 'vat_rate', 'net_unit_price', 'net_total', 'vat_amount', 'gross_total', 'budget_unit_price', 'price_diff_pct'].map((k) => [k, (r as unknown as Record<string, unknown>)[k] == null ? null : Number((r as unknown as Record<string, unknown>)[k])])) })))
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Purchases</h1>
        <div className="actions"><Link className="btn" to="/purchases/new">+ New purchase</Link><button className="secondary" onClick={exportXlsx}>Export to Excel</button></div>
      </div>
      <div className="card row">
        <div><label>Project</label><select value={f.project} onChange={set('project')}><option value="">All</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div>
        <div><label>Supplier</label><select value={f.supplier} onChange={set('supplier')}><option value="">All</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label>Recorded by</label><select value={f.employee} onChange={set('employee')}><option value="">All</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
        <div><label>Category</label><select value={f.category} onChange={set('category')}><option value="">All</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label>Budget check</label><select value={f.check} onChange={set('check')}><option value="">All</option><option>Over budget</option><option>Not in budget</option><option>OK</option><option>Return</option></select></div>
        <div><label>From</label><input type="date" value={f.from} onChange={set('from')} /></div>
        <div><label>To</label><input type="date" value={f.to} onChange={set('to')} /></div>
        <div><label>Search</label><input placeholder="Item, brand, invoice…" value={f.q} onChange={set('q')} /></div>
      </div>
      <div className="stats">
        <div className="stat"><div className="muted">Lines</div><div className="v">{shown.length}</div></div>
        <div className="stat"><div className="muted">Net (AZN)</div><div className="v">{azn(tot.net)}</div></div>
        <div className="stat"><div className="muted">VAT (AZN)</div><div className="v">{azn(tot.vat)}</div></div>
        <div className="stat"><div className="muted">Total incl. VAT (AZN)</div><div className="v">{azn(tot.gross)}</div></div>
      </div>
      {loading ? <p className="muted">Loading…</p> : (
        <div className="table-wrap card" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Date</th><th>No</th><th>Supplier</th><th>Project</th><th>Item</th><th className="hide-mobile">Brand</th><th className="num">Qty</th><th className="num">Net unit</th><th className="num">Budget unit</th><th className="num">Diff</th><th className="num">Total</th><th>Check</th><th className="hide-mobile">By</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={r.budget_check === 'Over budget' ? 'over' : ''}>
                  <td>{fmtDate(r.purchase_date)}</td>
                  <td><Link to={`/purchases/${r.purchase_id}`}>{r.purchase_no}</Link></td>
                  <td>{r.supplier_name}</td><td>{r.project_code}</td><td>{r.description}</td><td className="hide-mobile">{r.brand}</td>
                  <td className="num">{Number(r.quantity)} {r.unit}</td><td className="num">{azn(r.net_unit_price)}</td>
                  <td className="num">{azn(r.budget_unit_price)}</td><td className="num">{pct(r.price_diff_pct)}</td>
                  <td className="num">{azn(r.gross_total)}</td><td><CheckPill s={r.budget_check} /></td><td className="hide-mobile">{r.recorded_by_name}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={13} className="muted">No purchases match.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
