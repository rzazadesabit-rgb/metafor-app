import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { azn } from '../lib/format'
import { exportRows } from '../lib/excel'

interface SB { supplier_id: string; name: string; purchases_gross: number; paid: number; refunds: number; owed: number; deposits_held: number }
interface EB { employee_id: string; full_name: string; spent_own_money: number; reimbursed: number; owed: number }

export default function Balances() {
  const [sb, setSb] = useState<SB[]>([])
  const [eb, setEb] = useState<EB[]>([])
  useEffect(() => {
    supabase.from('supplier_balances').select('*').order('name').then(({ data }) => setSb(data ?? []))
    supabase.from('employee_balances').select('*').order('full_name').then(({ data }) => setEb(data ?? []))
  }, [])
  const sum = <T,>(rows: T[], k: keyof T) => rows.reduce((a, r) => a + Number(r[k]), 0)

  function exportXlsx() {
    exportRows('metafor-supplier-balances.xlsx', 'Supplier balances', [
      { header: 'Supplier', key: 'name', width: 28 }, { header: 'Purchases incl. VAT (AZN)', key: 'purchases_gross', numFmt: '#,##0.00', width: 20 },
      { header: 'Paid (AZN)', key: 'paid', numFmt: '#,##0.00' }, { header: 'Refunds (AZN)', key: 'refunds', numFmt: '#,##0.00' },
      { header: 'Owed to supplier (AZN)', key: 'owed', numFmt: '#,##0.00', width: 20 }, { header: 'Deposits held (AZN)', key: 'deposits_held', numFmt: '#,##0.00', width: 18 },
    ], sb.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === 'name' || k === 'supplier_id' ? v : Number(v)]))))
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}><h1>Balances</h1><button className="secondary" onClick={exportXlsx}>Export suppliers to Excel</button></div>
      <div className="stats">
        <div className="stat"><div className="muted">We owe suppliers</div><div className="v">{azn(sb.filter((r) => Number(r.owed) > 0).reduce((a, r) => a + Number(r.owed), 0))}</div></div>
        <div className="stat"><div className="muted">Deposits held by suppliers</div><div className="v">{azn(sum(sb, 'deposits_held'))}</div></div>
        <div className="stat"><div className="muted">We owe employees</div><div className="v">{azn(eb.filter((r) => Number(r.owed) > 0).reduce((a, r) => a + Number(r.owed), 0))}</div></div>
      </div>
      <h2>Suppliers</h2>
      <p className="muted">Owed = purchases (returns lower it) − payments + refunds. A negative number means the supplier owes us.</p>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Supplier</th><th className="num">Purchases</th><th className="num">Paid</th><th className="num">Refunds</th><th className="num">Owed</th><th className="num">Deposits held</th></tr></thead>
          <tbody>{sb.filter((r) => Number(r.purchases_gross) || Number(r.paid) || Number(r.deposits_held)).map((r) => (
            <tr key={r.supplier_id}><td>{r.name}</td><td className="num">{azn(r.purchases_gross)}</td><td className="num">{azn(r.paid)}</td><td className="num">{azn(r.refunds)}</td>
              <td className="num"><strong style={{ color: Number(r.owed) > 0.004 ? 'var(--red)' : undefined }}>{azn(r.owed)}</strong></td><td className="num">{azn(r.deposits_held)}</td></tr>
          ))}</tbody>
          <tfoot><tr><td>Total</td><td className="num">{azn(sum(sb, 'purchases_gross'))}</td><td className="num">{azn(sum(sb, 'paid'))}</td><td className="num">{azn(sum(sb, 'refunds'))}</td><td className="num">{azn(sum(sb, 'owed'))}</td><td className="num">{azn(sum(sb, 'deposits_held'))}</td></tr></tfoot>
        </table>
      </div>
      <h2>Employees</h2>
      <p className="muted">Owed = money employees spent from their own pocket − reimbursements.</p>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Employee</th><th className="num">Spent own money</th><th className="num">Reimbursed</th><th className="num">Owed to employee</th></tr></thead>
          <tbody>{eb.map((r) => (
            <tr key={r.employee_id}><td>{r.full_name}</td><td className="num">{azn(r.spent_own_money)}</td><td className="num">{azn(r.reimbursed)}</td>
              <td className="num"><strong style={{ color: Number(r.owed) > 0.004 ? 'var(--red)' : undefined }}>{azn(r.owed)}</strong></td></tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}
