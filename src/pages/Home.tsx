import Avatar from '../components/Avatar'
import PushToggle from '../components/PushToggle'
import { backupProblem, useBackup } from '../components/BackupStatus'
import type { PushState } from '../lib/push'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { LineChecked } from '../lib/types'
import { azn, fmtDate, pct } from '../lib/format'
import { az } from '../lib/labels'
import { AlertTriangle, Camera, CalendarRange, HardHat, ScanText, Truck } from 'lucide-react'

export default function Home() {
  const { me, projects, budget, isAdmin } = useData()
  const { backup } = useBackup()
  const [push, setPush] = useState<PushState | null>(null)
  const [hidePush, setHidePush] = useState(() => localStorage.getItem('hidePushPrompt') === '1')
  const [spent, setSpent] = useState<Record<string, number>>({})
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
    supabase.from('purchase_lines_checked').select('project_id, net_total').limit(20000)
      .then(({ data }) => { const m: Record<string, number> = {}; for (const r of data ?? []) m[r.project_id] = (m[r.project_id] ?? 0) + Number(r.net_total); setSpent(m) })
    supabase.from('purchases').select('status').neq('status', 'confirmed')
      .then(({ data }) => setDrafts({ ready: (data ?? []).filter((r) => r.status === 'review').length, reading: (data ?? []).filter((r) => r.status === 'reading').length }))
  }, [])

  const budgetOf = (pid: string) => budget.filter((b) => b.project_id === pid).reduce((a, b) => a + Number(b.quantity) * Number(b.unit_price), 0)
  const pipes = projects.filter((p) => p.status !== 'Completed').map((p) => ({ p, spent: spent[p.id] ?? 0, budget: budgetOf(p.id) }))
    .sort((a, b) => b.spent - a.spent)
  const scale = Math.max(1, ...pipes.map((x) => Math.max(x.budget, x.spent)))
  const now = new Date()
  const AZ_MONTHS = ['yanvar','fevral','mart','aprel','may','iyun','iyul','avqust','sentyabr','oktyabr','noyabr','dekabr']
  const AZ_DAYS = ['bazar','bazar ertəsi','çərşənbə axşamı','çərşənbə','cümə axşamı','cümə','şənbə']
  const today = `${now.getDate()} ${AZ_MONTHS[now.getMonth()]}, ${AZ_DAYS[now.getDay()]}`

  return (
    <div>
      <div className="page-head">
        <Link to="/profile" className="hello"><Avatar p={me} size={56} /><div><h1>Salam{me?.full_name ? `, ${me.full_name.split(' ')[0]}` : ''}</h1><div className="muted">{today}</div></div></Link>
        <Link to="/purchases/new" className="btn"><Camera />Alış qeyd et</Link>
      </div>
      {isAdmin && backupProblem(backup) && (
        <Link to="/profile" className="alert-item" style={{ marginBottom: 14 }}>
          <AlertTriangle /><div><strong>Ehtiyat nüsxə ilə problem var</strong><div className="muted">{backup && !backup.ok ? backup.error : 'Son nüsxə 36 saatdan köhnədir.'} Ətraflı: Profilim.</div></div>
        </Link>
      )}
      {!hidePush && push !== 'on' && push !== 'unsupported' && push !== 'denied' && (
        <div className="card push-prompt" style={{ display: push ? undefined : 'none' }}>
          <div><strong>Büdcədən baha alışlar barədə telefona bildiriş alın</strong>
            <div className="muted">{push === 'needs-install' ? 'Əvvəlcə app-ı ana ekrana əlavə edin, sonra ikonundan açın.' : 'Kimsə büdcədən baha mal qeyd edəndə dərhal xəbər tutacaqsınız.'}</div></div>
          <div className="actions" style={{ margin: 0 }}>
            <PushToggle compact onChange={setPush} />
            <button className="link-btn" onClick={() => { localStorage.setItem('hidePushPrompt', '1'); setHidePush(true) }}>Sonra</button>
          </div>
        </div>
      )}
      {drafts.ready + drafts.reading > 0 && (
        <Link to="/pending" className="drafts-banner">
          <ScanText />
          <span>{drafts.ready > 0 && <><strong>{drafts.ready} sənəd</strong> oxunub və təsdiqinizi gözləyir. </>}{drafts.reading > 0 && <>{drafts.reading} sənədi Claude hələ oxuyur.</>}</span>
          <strong>Bax</strong>
        </Link>
      )}
      <div className="ledger">
        <div><div className="k"><CalendarRange />Bu ay xərclənib</div><div className="v">{azn(month)}<small>AZN</small></div></div>
        <div><div className="k"><Truck />Təchizatçılara borc</div><div className="v">{azn(owedSup)}<small>AZN</small></div></div>
        <div><div className="k"><HardHat />İşçilərə borc</div><div className="v">{azn(owedEmp)}<small>AZN</small></div></div>
        <div className={over.length ? 'alert' : ''}><div className="k"><AlertTriangle />Büdcədən baha (30 gün)</div><div className="v">{over.length}<small>mal</small></div></div>
      </div>

      {pipes.length > 0 && (
        <div className="pipes">
          <div className="pipes-head"><h2>Layihələr: xərc və büdcə</h2><span className="muted">ƏDV-siz</span></div>
          {pipes.map(({ p, spent: sp, budget: bu }) => {
            const hot = bu > 0 && sp > bu
            const share = bu > 0 ? sp / bu : null
            return (
              <Link key={p.id} to={`/projects/${p.id}`} className="pipe-row">
                <div className="name">{p.code}<small>{p.name}</small></div>
                <div className="pipe" role="img" aria-label={`${p.code}: ${azn(sp)} AZN xərclənib${bu ? `, büdcə ${azn(bu)} AZN` : ''}`}>
                  <div className={hot ? 'fill hot' : 'fill'} style={{ width: `${Math.max(sp > 0 ? 1.5 : 0, (sp / scale) * 100)}%` }} />
                  {bu > 0 && <div className="valve" style={{ left: `${(bu / scale) * 100}%` }} />}
                </div>
                <div className="fig"><strong>{azn(sp)}</strong> / {bu ? azn(bu) : '—'}
                  <span className={hot ? 'pct hot' : 'pct'}>{share == null ? 'büdcə yoxdur' : hot ? `büdcəni ${Math.round((share - 1) * 100)}% keçib` : `büdcənin ${Math.round(share * 100)}%-i`}</span></div>
              </Link>
            )
          })}
        </div>
      )}

      {over.length > 0 && <>
        <h2>Büdcədən baha alınan mallar</h2>
        <div className="alert-list">
          {over.map((l) => (
            <Link key={l.id} to={`/purchases/${l.purchase_id}`} className="alert-item">
              <AlertTriangle />
              <div><div className="what">{l.project_code} · {l.description}</div>
                <div className="det">{azn(l.net_unit_price)} AZN/{az(l.unit)} alınıb, büdcə {azn(l.budget_unit_price)} · {Number(l.quantity)} {az(l.unit)} · {l.supplier_name} · {fmtDate(l.purchase_date)}</div></div>
              <div className="delta">+{azn((Number(l.net_unit_price) - Number(l.budget_unit_price)) * Number(l.quantity))} AZN<div className="det" style={{ textAlign: 'right' }}>{pct(l.price_diff_pct)}</div></div>
            </Link>
          ))}
        </div>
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
