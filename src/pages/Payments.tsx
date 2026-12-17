import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { Payment } from '../lib/types'
import { PAYMENT_METHODS, PAYMENT_TYPES } from '../lib/types'
import { azn, fmtDate } from '../lib/format'
import { confirmExport, exportRows } from '../lib/excel'
import { az } from '../lib/labels'

export default function Payments() {
  const { suppliers, profiles, projects } = useData()
  const [rows, setRows] = useState<(Payment & { purchases: { purchase_no: string } | null })[]>([])
  const [f, setF] = useState({ type: '', method: '', supplier: '', employee: '', from: '', to: '' })

  useEffect(() => {
    let q = supabase.from('payments').select('*, purchases(purchase_no)').order('payment_date', { ascending: false }).order('payment_no', { ascending: false }).limit(5000)
    if (f.type) q = q.eq('type', f.type)
    if (f.method) q = q.eq('method', f.method)
    if (f.supplier) q = q.eq('supplier_id', f.supplier)
    if (f.employee) q = q.eq('employee_id', f.employee)
    if (f.from) q = q.gte('payment_date', f.from)
    if (f.to) q = q.lte('payment_date', f.to)
    q.then(({ data }) => setRows((data as typeof rows) ?? []))
  }, [f])

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const name = (id: string | null, list: { id: string; name?: string; full_name?: string; code?: string }[]) => {
    const x = list.find((i) => i.id === id); return x ? (x.name ?? x.full_name ?? x.code ?? '') : ''
  }
  const total = rows.reduce((a, r) => a + Number(r.amount), 0)

  function exportXlsx() {
    if (!confirmExport('Ödənişlər', rows.length, { from: f.from, to: f.to })) return
    exportRows(`metafor-odenisler-${new Date().toISOString().slice(0, 10)}.xlsx`, 'Ödənişlər', [
      { header: 'Ödəniş №', key: 'payment_no', width: 12 }, { header: 'Tarix', key: 'date', width: 12 }, { header: 'Növ', key: 'type', width: 15 },
      { header: 'Təchizatçı', key: 'supplier', width: 26 }, { header: 'Alış №', key: 'purchase_no', width: 12 }, { header: 'Layihə kodu', key: 'project', width: 12 },
      { header: 'Üsul', key: 'method', width: 18 }, { header: 'Məbləğ (AZN)', key: 'amount', numFmt: '#,##0.00' }, { header: 'İşçi', key: 'employee', width: 18 },
      { header: 'Qeyd', key: 'note', width: 40 },
    ], rows.map((r) => ({ ...r, type: az(r.type), method: az(r.method), date: new Date(r.payment_date), amount: Number(r.amount), supplier: name(r.supplier_id, suppliers),
      purchase_no: r.purchases?.purchase_no, project: projects.find((p) => p.id === r.project_id)?.code, employee: name(r.employee_id, profiles) })))
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Ödənişlər</h1>
        <div className="actions"><Link className="btn" to="/payments/new">+ Yeni ödəniş</Link><button className="secondary" onClick={exportXlsx}>Excelə çıxar</button></div>
      </div>
      <div className="card row">
        <div><label>Növ</label><select value={f.type} onChange={set('type')}><option value="">Hamısı</option>{PAYMENT_TYPES.map((t) => <option key={t} value={t}>{az(t)}</option>)}</select></div>
        <div><label>Üsul</label><select value={f.method} onChange={set('method')}><option value="">Hamısı</option>{PAYMENT_METHODS.map((t) => <option key={t} value={t}>{az(t)}</option>)}</select></div>
        <div><label>Təchizatçı</label><select value={f.supplier} onChange={set('supplier')}><option value="">Hamısı</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label>İşçi</label><select value={f.employee} onChange={set('employee')}><option value="">Hamısı</option>{profiles.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></div>
        <div><label>Başlanğıc</label><input type="date" value={f.from} onChange={set('from')} /></div>
        <div><label>Son</label><input type="date" value={f.to} onChange={set('to')} /></div>
      </div>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>№</th><th>Tarix</th><th>Növ</th><th>Təchizatçı</th><th>Alış</th><th>Üsul</th><th>İşçi</th><th className="num">Məbləğ (AZN)</th><th className="hide-mobile">Qeyd</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><Link to={`/payments/${r.id}`}>{r.payment_no}</Link></td><td>{fmtDate(r.payment_date)}</td><td>{az(r.type)}</td>
                <td>{name(r.supplier_id, suppliers)}</td>
                <td>{r.purchase_id ? <Link to={`/purchases/${r.purchase_id}`}>{r.purchases?.purchase_no}</Link> : ''}</td>
                <td>{az(r.method)}</td><td>{name(r.employee_id, profiles)}</td><td className="num">{azn(r.amount)}</td><td className="hide-mobile">{r.note}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={9} className="muted">Uyğun ödəniş tapılmadı.</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={7}>Cəmi</td><td className="num">{azn(total)}</td><td className="hide-mobile"></td></tr></tfoot>
        </table>
      </div>
    </div>
  )
}
