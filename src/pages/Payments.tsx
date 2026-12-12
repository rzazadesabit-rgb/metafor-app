import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { Payment } from '../lib/types'
import { PAYMENT_METHODS, PAYMENT_TYPES } from '../lib/types'
import { azn, fmtDate } from '../lib/format'
import { exportRows } from '../lib/excel'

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
    exportRows(`metafor-payments-${new Date().toISOString().slice(0, 10)}.xlsx`, 'Payments', [
      { header: 'Payment No', key: 'payment_no', width: 12 }, { header: 'Date', key: 'date', width: 12 }, { header: 'Type', key: 'type', width: 15 },
      { header: 'Supplier', key: 'supplier', width: 26 }, { header: 'Purchase No', key: 'purchase_no', width: 12 }, { header: 'Project Code', key: 'project', width: 12 },
      { header: 'Method', key: 'method', width: 18 }, { header: 'Amount (AZN)', key: 'amount', numFmt: '#,##0.00' }, { header: 'Employee', key: 'employee', width: 18 },
      { header: 'Note', key: 'note', width: 40 },
    ], rows.map((r) => ({ ...r, date: new Date(r.payment_date), amount: Number(r.amount), supplier: name(r.supplier_id, suppliers),
      purchase_no: r.purchases?.purchase_no, project: projects.find((p) => p.id === r.project_id)?.code, employee: name(r.employee_id, profiles) })))
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Payments</h1>
        <div className="actions"><Link className="btn" to="/payments/new">+ New payment</Link><button className="secondary" onClick={exportXlsx}>Export to Excel</button></div>
      </div>
      <div className="card row">
        <div><label>Type</label><select value={f.type} onChange={set('type')}><option value="">All</option>{PAYMENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label>Method</label><select value={f.method} onChange={set('method')}><option value="">All</option>{PAYMENT_METHODS.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label>Supplier</label><select value={f.supplier} onChange={set('supplier')}><option value="">All</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label>Employee</label><select value={f.employee} onChange={set('employee')}><option value="">All</option>{profiles.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></div>
        <div><label>From</label><input type="date" value={f.from} onChange={set('from')} /></div>
        <div><label>To</label><input type="date" value={f.to} onChange={set('to')} /></div>
      </div>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>No</th><th>Date</th><th>Type</th><th>Supplier</th><th>Purchase</th><th>Method</th><th>Employee</th><th className="num">Amount (AZN)</th><th className="hide-mobile">Note</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><Link to={`/payments/${r.id}`}>{r.payment_no}</Link></td><td>{fmtDate(r.payment_date)}</td><td>{r.type}</td>
                <td>{name(r.supplier_id, suppliers)}</td>
                <td>{r.purchase_id ? <Link to={`/purchases/${r.purchase_id}`}>{r.purchases?.purchase_no}</Link> : ''}</td>
                <td>{r.method}</td><td>{name(r.employee_id, profiles)}</td><td className="num">{azn(r.amount)}</td><td className="hide-mobile">{r.note}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={9} className="muted">No payments match.</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={7}>Total</td><td className="num">{azn(total)}</td><td className="hide-mobile"></td></tr></tfoot>
        </table>
      </div>
    </div>
  )
}
