import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { LineChecked } from '../lib/types'
import { CATEGORIES } from '../lib/types'
import { azn, fmtDate, pct } from '../lib/format'
import { confirmExport, exportRows } from '../lib/excel'
import { az } from '../lib/labels'

export function CheckPill({ s }: { s: string }) {
  if (s === 'Over budget') return <span className="pill over">Büdcədən baha</span>
  if (s === 'Not in budget') return <span className="pill notin">Büdcədə yoxdur</span>
  if (s === 'Return') return <span className="pill grey">Qaytarma</span>
  return <span className="pill ok">Uyğun</span>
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
    if (!confirmExport('Alışlar', shown.length, { project: projects.find((p) => p.id === f.project)?.code, from: f.from, to: f.to })) return
    exportRows(`metafor-alislar-${new Date().toISOString().slice(0, 10)}.xlsx`, 'Alışlar', [
      { header: 'Alış №', key: 'purchase_no', width: 12 }, { header: 'Tarix', key: 'date', width: 12 },
      { header: 'Təchizatçı', key: 'supplier_name', width: 26 }, { header: 'Sənəd №', key: 'document_no', width: 14 },
      { header: 'Layihə kodu', key: 'project_code', width: 12 }, { header: 'Mal kodu', key: 'budget_item_code', width: 16 },
      { header: 'Malın adı', key: 'description', width: 34 }, { header: 'Marka', key: 'brand', width: 14 },
      { header: 'Kateqoriya', key: 'category', width: 14 }, { header: 'Ölçü vahidi', key: 'unit', width: 7 },
      { header: 'Miqdar', key: 'quantity', width: 9 }, { header: 'Sənəddəki vahid qiymət (AZN)', key: 'doc_unit_price', numFmt: '#,##0.00' },
      { header: 'ƏDV', key: 'vat_mode', width: 11 }, { header: 'ƏDV dərəcəsi', key: 'vat_rate', numFmt: '0%', width: 9 },
      { header: 'ƏDV-siz vahid qiymət (AZN)', key: 'net_unit_price', numFmt: '#,##0.00' }, { header: 'ƏDV-siz cəm (AZN)', key: 'net_total', numFmt: '#,##0.00' },
      { header: 'ƏDV (AZN)', key: 'vat_amount', numFmt: '#,##0.00' }, { header: 'Cəmi ƏDV daxil (AZN)', key: 'gross_total', numFmt: '#,##0.00' },
      { header: 'Büdcə vahid qiyməti (AZN)', key: 'budget_unit_price', numFmt: '#,##0.00' }, { header: 'Büdcədən fərq', key: 'price_diff_pct', numFmt: '0.0%' },
      { header: 'Büdcə yoxlaması', key: 'budget_check', width: 14 }, { header: 'Qeyd edən', key: 'recorded_by_name', width: 18 },
    ], shown.map((r) => ({ ...r, category: az(r.category), unit: az(r.unit), vat_mode: az(r.vat_mode), budget_check: az(r.budget_check), date: r.purchase_date ? new Date(r.purchase_date) : null,
      ...Object.fromEntries(['quantity', 'doc_unit_price', 'vat_rate', 'net_unit_price', 'net_total', 'vat_amount', 'gross_total', 'budget_unit_price', 'price_diff_pct'].map((k) => [k, (r as unknown as Record<string, unknown>)[k] == null ? null : Number((r as unknown as Record<string, unknown>)[k])])) })))
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Alışlar</h1>
        <div className="actions"><Link className="btn" to="/purchases/new">+ Yeni alış</Link><button className="secondary" onClick={exportXlsx}>Excelə çıxar</button></div>
      </div>
      <div className="card row">
        <div><label>Layihə</label><select value={f.project} onChange={set('project')}><option value="">Hamısı</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div>
        <div><label>Təchizatçı</label><select value={f.supplier} onChange={set('supplier')}><option value="">Hamısı</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label>Qeyd edən</label><select value={f.employee} onChange={set('employee')}><option value="">Hamısı</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
        <div><label>Kateqoriya</label><select value={f.category} onChange={set('category')}><option value="">Hamısı</option>{CATEGORIES.map((c) => <option key={c} value={c}>{az(c)}</option>)}</select></div>
        <div><label>Büdcə yoxlaması</label><select value={f.check} onChange={set('check')}><option value="">Hamısı</option><option value="Over budget">Büdcədən baha</option><option value="Not in budget">Büdcədə yoxdur</option><option value="OK">Uyğun</option><option value="Return">Qaytarma</option></select></div>
        <div><label>Başlanğıc</label><input type="date" value={f.from} onChange={set('from')} /></div>
        <div><label>Son</label><input type="date" value={f.to} onChange={set('to')} /></div>
        <div><label>Axtarış</label><input placeholder="Mal, marka, faktura…" value={f.q} onChange={set('q')} /></div>
      </div>
      <div className="stats">
        <div className="stat"><div className="muted">Sətirlər</div><div className="v">{shown.length}</div></div>
        <div className="stat"><div className="muted">ƏDV-siz (AZN)</div><div className="v">{azn(tot.net)}</div></div>
        <div className="stat"><div className="muted">ƏDV (AZN)</div><div className="v">{azn(tot.vat)}</div></div>
        <div className="stat"><div className="muted">Cəmi ƏDV daxil (AZN)</div><div className="v">{azn(tot.gross)}</div></div>
      </div>
      {loading ? <p className="muted">Yüklənir…</p> : (
        <div className="table-wrap card" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Tarix</th><th>№</th><th>Təchizatçı</th><th>Layihə</th><th>Mal</th><th className="hide-mobile">Marka</th><th className="num">Miqdar</th><th className="num">Vahid (ƏDV-siz)</th><th className="num">Büdcə vahidi</th><th className="num">Fərq</th><th className="num">Cəmi</th><th>Yoxlama</th><th className="hide-mobile">Qeyd edən</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={r.budget_check === 'Over budget' ? 'over' : ''}>
                  <td>{fmtDate(r.purchase_date)}</td>
                  <td><Link to={`/purchases/${r.purchase_id}`}>{r.purchase_no}</Link></td>
                  <td>{r.supplier_name}</td><td>{r.project_code}</td><td>{r.description}</td><td className="hide-mobile">{r.brand}</td>
                  <td className="num">{Number(r.quantity)} {az(r.unit)}</td><td className="num">{azn(r.net_unit_price)}</td>
                  <td className="num">{azn(r.budget_unit_price)}</td><td className="num">{pct(r.price_diff_pct)}</td>
                  <td className="num">{azn(r.gross_total)}</td><td><CheckPill s={r.budget_check} /></td><td className="hide-mobile">{r.recorded_by_name}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={13} className="muted">Uyğun alış tapılmadı.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
