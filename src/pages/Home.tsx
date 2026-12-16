import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { LineChecked } from '../lib/types'
import { azn, fmtDate, pct } from '../lib/format'
import { az } from '../lib/labels'

export default function Home() {
  const { me } = useData()
  const [month, setMonth] = useState(0)
  const [owedSup, setOwedSup] = useState(0)
  const [owedEmp, setOwedEmp] = useState(0)
  const [over, setOver] = useState<LineChecked[]>([])
  const [recent, setRecent] = useState<LineChecked[]>([])
  const [drafts, setDrafts] = useState({ ready: 0, reading: 0 })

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
    supabase.from('purchases').select('status').neq('status', 'confirmed')
      .then(({ data }) => setDrafts({ ready: (data ?? []).filter((r) => r.status === 'review').length, reading: (data ?? []).filter((r) => r.status === 'reading').length }))
  }, [])

  return (
    <div>
      <h1>Salam{me?.full_name ? `, ${me.full_name}` : ''}</h1>
      <Link to="/purchases/new" className="btn big-btn" style={{ marginBottom: 14 }}>+ Alış qeyd et</Link>
      {drafts.ready + drafts.reading > 0 && (
        <Link to="/pending" className="info" style={{ display: 'block', marginBottom: 14 }}>
          {drafts.ready > 0 && <><strong>{drafts.ready} sənəd</strong> oxunub və təsdiqinizi gözləyir. </>}
          {drafts.reading > 0 && <>{drafts.reading} sənəd Claude tərəfindən oxunmağı gözləyir. </>}
          Bax →
        </Link>
      )}
      <div className="stats">
        <div className="stat"><div className="muted">Bu ay xərclənib (ƏDV daxil)</div><div className="v">{azn(month)} AZN</div></div>
        <div className="stat"><div className="muted">Təchizatçılara borcumuz</div><div className="v">{azn(owedSup)} AZN</div></div>
        <div className="stat"><div className="muted">İşçilərə borcumuz</div><div className="v">{azn(owedEmp)} AZN</div></div>
        <div className="stat"><div className="muted">Büdcədən baha mallar (30 gün)</div><div className="v" style={{ color: over.length ? 'var(--red)' : undefined }}>{over.length}</div></div>
      </div>
      {over.length > 0 && <>
        <h2>Büdcəyə görə qiymət artımları (son 30 gün)</h2>
        {over.map((l) => (
          <div key={l.id} className="warn">
            <Link to={`/purchases/${l.purchase_id}`} style={{ color: 'inherit' }}>
              {l.project_code}: {l.description} {azn(l.net_unit_price)} AZN/{az(l.unit)} qiymətə alınıb, büdcə {azn(l.budget_unit_price)} ({pct(l.price_diff_pct)}, {Number(l.quantity)} {az(l.unit)} üçün +{azn((Number(l.net_unit_price) - Number(l.budget_unit_price)) * Number(l.quantity))} AZN) · {l.supplier_name} · {fmtDate(l.purchase_date)}
            </Link>
          </div>
        ))}
      </>}
      <h2>Son alışlar</h2>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Tarix</th><th>№</th><th>Layihə</th><th>Mal</th><th className="num">Cəmi</th><th className="hide-mobile">Qeyd edən</th></tr></thead>
          <tbody>{recent.map((r) => <tr key={r.id} className={r.budget_check === 'Over budget' ? 'over' : ''}><td>{fmtDate(r.purchase_date)}</td><td><Link to={`/purchases/${r.purchase_id}`}>{r.purchase_no}</Link></td><td>{r.project_code}</td><td>{r.description}</td><td className="num">{azn(r.gross_total)}</td><td className="hide-mobile">{r.recorded_by_name}</td></tr>)}
          {recent.length === 0 && <tr><td colSpan={6} className="muted">Hələ alış yoxdur.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  )
}
