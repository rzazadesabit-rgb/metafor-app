import Avatar from '../components/Avatar'
import PushToggle from '../components/PushToggle'
import { backupProblem, useBackup } from '../components/BackupStatus'
import type { PushState } from '../lib/push'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { LineChecked } from '../lib/types'
import { azn, fmtDate } from '../lib/format'
import { AlertTriangle, Camera, CalendarRange, HardHat, ScanText, Truck } from 'lucide-react'
import CostSplit, { type CostRow } from '../components/CostSplit'

export default function Home() {
  const { me, projects, budget, isAdmin } = useData()
  const { backup } = useBackup()
  const [push, setPush] = useState<PushState | null>(null)
  const [hidePush, setHidePush] = useState(() => localStorage.getItem('hidePushPrompt') === '1')
  const [spent, setSpent] = useState<Record<string, number>>({})
  const [month, setMonth] = useState(0)
  const [owedSup, setOwedSup] = useState(0)
  const [owedEmp, setOwedEmp] = useState(0)
  const [yearly, setYearly] = useState<{ year: number; cost_type: string; net: number }[]>([])
  const [year, setYear] = useState(new Date().getFullYear())
  const [recent, setRecent] = useState<LineChecked[]>([])
  const [drafts, setDrafts] = useState({ ready: 0, reading: 0 })
  const [adv, setAdv] = useState<Record<string, number>>({})

  useEffect(() => {
    const start = new Date(); start.setDate(1)
    supabase.from('purchase_lines_checked').select('gross_total').gte('purchase_date', start.toISOString().slice(0, 10))
      .then(({ data }) => setMonth((data ?? []).reduce((a, r) => a + Number(r.gross_total), 0)))
    supabase.from('supplier_balances').select('owed').then(({ data }) => setOwedSup((data ?? []).reduce((a, r) => a + Math.max(0, Number(r.owed)), 0)))
    supabase.from('employee_balances').select('owed').then(({ data }) => setOwedEmp((data ?? []).reduce((a, r) => a + Math.max(0, Number(r.owed)), 0)))
    supabase.from('yearly_costs').select('year, cost_type, net')
      .then(({ data }) => setYearly((data ?? []).map((r) => ({ year: Number(r.year), cost_type: r.cost_type, net: Number(r.net) }))))
    supabase.from('purchase_lines_checked').select('*').order('created_at', { ascending: false }).limit(10)
      .then(({ data }) => setRecent((data as LineChecked[]) ?? []))
    supabase.from('purchase_lines_checked').select('project_id, net_total').limit(20000)
      .then(({ data }) => { const m: Record<string, number> = {}; for (const r of data ?? []) m[r.project_id] = (m[r.project_id] ?? 0) + Number(r.net_total); setSpent(m) })
    supabase.from('project_advances').select('project_id, amount')
      .then(({ data }) => { const m: Record<string, number> = {}; for (const r of data ?? []) m[r.project_id] = (m[r.project_id] ?? 0) + Number(r.amount); setAdv(m) })
    supabase.from('purchases').select('status').neq('status', 'confirmed')
      .then(({ data }) => setDrafts({ ready: (data ?? []).filter((r) => r.status === 'review').length, reading: (data ?? []).filter((r) => r.status === 'reading').length }))
  }, [])

  const budgetOf = (pid: string) => budget.filter((b) => b.project_id === pid).reduce((a, b) => a + Number(b.quantity) * Number(b.unit_price), 0)
  const pipes = projects.filter((p) => p.status !== 'Completed').map((p) => ({ p, spent: spent[p.id] ?? 0, budget: budgetOf(p.id), adv: adv[p.id] ?? 0 }))
    .sort((a, b) => b.spent - a.spent)
  const scale = Math.max(1, ...pipes.map((x) => Math.max(x.budget, x.spent, x.adv)))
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
          <div><strong>Yeni fakturalar və büdcədən baha alışlar barədə telefona bildiriş alın</strong>
            <div className="muted">{push === 'needs-install' ? 'Əvvəlcə app-ı ana ekrana əlavə edin, sonra ikonundan açın.' : 'Yeni sənəd yüklənəndə və ya mal büdcədən baha alınanda dərhal xəbər tutacaqsınız.'}</div></div>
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
      </div>

      {pipes.length > 0 && (
        <div className="pipes">
          <div className="pipes-head"><h2>Layihələr: xərc və büdcə</h2><span className="muted pipes-legend"><i className="lg-fill" />xərc <i className="lg-valve" />büdcə <i className="lg-adv" />alınan avans · ƏDV-siz</span></div>
          {pipes.map(({ p, spent: sp, budget: bu, adv: av }) => {
            const hot = bu > 0 && sp > bu
            const share = bu > 0 ? sp / bu : null
            return (
              <Link key={p.id} to={`/projects/${p.id}`} className="pipe-row">
                <div className="name">{p.code}<small>{p.name}</small></div>
                <div className="pipe" role="img" aria-label={`${p.code}: ${azn(sp)} AZN xərclənib${bu ? `, büdcə ${azn(bu)} AZN` : ''}`}>
                  <div className={hot ? 'fill hot' : 'fill'} style={{ width: `${Math.max(sp > 0 ? 1.5 : 0, (sp / scale) * 100)}%` }} />
                  {bu > 0 && <div className="valve" style={{ left: `${(bu / scale) * 100}%` }} />}
                  {av > 0 && <div className="adv-mark" style={{ left: `${(av / scale) * 100}%` }} title={`Alınan avans: ${azn(av)} AZN`} />}
                </div>
                <div className="fig"><strong>{azn(sp)}</strong> / {bu ? azn(bu) : '—'}
                  {av > 0 && <span className="pct adv">avans {azn(av)}</span>}<span className={hot ? 'pct hot' : 'pct'}>{share == null ? 'büdcə yoxdur' : hot ? `büdcəni ${Math.round((share - 1) * 100)}% keçib` : `büdcənin ${Math.round(share * 100)}%-i`}</span></div>
              </Link>
            )
          })}
        </div>
      )}

      <YearCosts yearly={yearly} year={year} setYear={setYear} />

      <h2>Son alışlar</h2>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Tarix</th><th>№</th><th>Layihə</th><th>Mal</th><th className="num">Cəmi</th><th className="hide-mobile">Qeyd edən</th></tr></thead>
          <tbody>{recent.map((r) => <tr key={r.id} className={r.budget_check === 'Over budget' ? 'over' : ''}><td>{fmtDate(r.purchase_date)}</td><td><Link to={`/purchases/${r.purchase_id}`}>{r.purchase_no}</Link></td><td>{r.project_code}</td><td>{r.description}</td><td className="num">{azn(r.gross_total)}</td><td className="hide-mobile">{r.recorded_by_name}</td></tr>)}
          {recent.length === 0 && <tr><td colSpan={6} className="muted">Hələ alış yoxdur.</td></tr>}</tbody>
        </table>
      </div>
      <p className="app-version">Metafor app · versiya {__APP_VERSION__}</p>
    </div>
  )
}

function YearCosts({ yearly, year, setYear }: { yearly: { year: number; cost_type: string; net: number }[]; year: number; setYear: (y: number) => void }) {
  const years = [...new Set([new Date().getFullYear(), ...yearly.map((y) => y.year)])].sort((a, b) => b - a)
  const rows: CostRow = { Materials: 0, Labour: 0, Transport: 0, Other: 0 }
  for (const r of yearly) if (r.year === year) rows[r.cost_type as keyof CostRow] = (rows[r.cost_type as keyof CostRow] ?? 0) + r.net
  return (
    <div className="card">
      <div className="actions" style={{ justifyContent: 'space-between', margin: 0 }}>
        <h2 style={{ margin: 0 }}>Bütün layihələr: xərc növləri</h2>
        <div className="year-tabs" role="tablist">
          {years.map((y) => <button key={y} role="tab" aria-selected={y === year} className={y === year ? 'on' : ''} onClick={() => setYear(y)}>{y}</button>)}
        </div>
      </div>
      <CostSplit costs={rows} />
    </div>
  )
}
