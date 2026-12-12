import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { LineChecked } from '../lib/types'
import { azn, fmtDate, pct } from '../lib/format'

export default function Home() {
  const { me } = useData()
  const [month, setMonth] = useState(0)
  const [owedSup, setOwedSup] = useState(0)
  const [owedEmp, setOwedEmp] = useState(0)
  const [over, setOver] = useState<LineChecked[]>([])
  const [recent, setRecent] = useState<LineChecked[]>([])

  useEffect(() => {
    const start = new Date(); start.setDate(1)
    const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)
    supabase.from('purchase_lines_checked').select('gross_total').gte('purchase_date', start.toISOString().slice(0, 10))
      .then(({ data }) => setMonth((data ?? []).reduce((a, r) => a + Number(r.gross_total), 0)))
    supabase.from('supplier_balances').select('owed').then(({ data }) => setOwedSup((data ?? []).reduce((a, r) => a + Math.max(0, Number(r.owed)), 0)))
    supabase.from('employee_balances').select('owed').then(({ data }) => setOwedEmp((data ?? []).reduce((a, r) => a + Math.max(0, Number(r.owed)), 0)))
    supabase.from('purchase_lines_checked').select('*').eq('budget_check', 'Over budget').gte('purchase_date', since).order('purchase_date', { ascending: false }).limit(20)
      .then(({ data }) => setOver((data as LineChecked[]) ?? []))
    supabase.from('purchase_lines_checked').select('*').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setRecent((data as LineChecked[]) ?? []))
  }, [])

  return (
    <div>
      <h1>Hello{me?.full_name ? `, ${me.full_name}` : ''}</h1>
      <Link to="/purchases/new" className="btn big-btn" style={{ marginBottom: 14 }}>+ Record a purchase</Link>
      <div className="stats">
        <div className="stat"><div className="muted">Spent this month (incl. VAT)</div><div className="v">{azn(month)} AZN</div></div>
        <div className="stat"><div className="muted">We owe suppliers</div><div className="v">{azn(owedSup)} AZN</div></div>
        <div className="stat"><div className="muted">We owe employees</div><div className="v">{azn(owedEmp)} AZN</div></div>
        <div className="stat"><div className="muted">Over-budget items (30 days)</div><div className="v" style={{ color: over.length ? 'var(--red)' : undefined }}>{over.length}</div></div>
      </div>
      {over.length > 0 && <>
        <h2>Price increases vs. budget (last 30 days)</h2>
        {over.map((l) => (
          <div key={l.id} className="warn">
            <Link to={`/purchases/${l.purchase_id}`} style={{ color: 'inherit' }}>
              {l.project_code}: {l.description} bought at {azn(l.net_unit_price)} AZN/{l.unit}, budget {azn(l.budget_unit_price)} ({pct(l.price_diff_pct)}, +{azn((Number(l.net_unit_price) - Number(l.budget_unit_price)) * Number(l.quantity))} AZN on {Number(l.quantity)} {l.unit}) · {l.supplier_name} · {fmtDate(l.purchase_date)}
            </Link>
          </div>
        ))}
      </>}
      <h2>Latest purchases</h2>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Date</th><th>No</th><th>Project</th><th>Item</th><th className="num">Total</th><th className="hide-mobile">By</th></tr></thead>
          <tbody>{recent.map((r) => <tr key={r.id} className={r.budget_check === 'Over budget' ? 'over' : ''}><td>{fmtDate(r.purchase_date)}</td><td><Link to={`/purchases/${r.purchase_id}`}>{r.purchase_no}</Link></td><td>{r.project_code}</td><td>{r.description}</td><td className="num">{azn(r.gross_total)}</td><td className="hide-mobile">{r.recorded_by_name}</td></tr>)}
          {recent.length === 0 && <tr><td colSpan={6} className="muted">No purchases yet.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  )
}
