import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { PROJECT_STATUSES } from '../lib/types'
import { azn } from '../lib/format'
import { az, azError } from '../lib/labels'

interface Summary { project_id: string; code: string; name: string; client: string | null; status: string; budget_net: number; cost_net: number; cost_gross: number; over_budget_lines: number; not_in_budget_lines: number }

export default function Projects() {
  const { isAdmin, reload } = useData()
  const nav = useNavigate()
  const [rows, setRows] = useState<Summary[]>([])
  const [adding, setAdding] = useState(false)
  const [v, setV] = useState({ code: '', name: '', client: '', status: 'Active' })
  const [err, setErr] = useState('')
  const load = () => supabase.from('project_summary').select('*').order('code').then(({ data }) => setRows(data ?? []))
  useEffect(() => { load() }, [])
  const [nextHint, setNextHint] = useState('')
  useEffect(() => { if (adding) nextCode().then(setNextHint) }, [adding])

  // Next free code P-001, P-002, ... (all projects count, also closed ones)
  async function nextCode(): Promise<string> {
    const { data } = await supabase.from('projects').select('code')
    const max = Math.max(0, ...(data ?? []).map((p) => { const m = /^P-(\d+)$/i.exec(String(p.code).trim()); return m ? Number(m[1]) : 0 }))
    return `P-${String(max + 1).padStart(3, '0')}`
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    let error = null; let created: { id: string } | null = null
    for (let i = 0; i < 3; i++) { // retry if two people add a project at the same moment
      const code = await nextCode()
      ;({ data: created, error } = await supabase.from('projects').insert({ code, name: v.name.trim(), client: v.client.trim() || null, status: v.status }).select('id').single())
      if (!error || error.code !== '23505') break
    }
    if (error || !created) { setErr(azError(error ?? 'Layihə yaradılmadı')); return }
    setAdding(false); setV({ code: '', name: '', client: '', status: 'Active' }); setErr(''); reload()
    nav(`/projects/${created.id}`) // open the new project: dashboard and BOQ upload are there
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Layihələr</h1>
        {isAdmin && <button onClick={() => setAdding(!adding)}>+ Yeni layihə</button>}
      </div>
      {adding && (
        <form className="card" onSubmit={add}>
          {err && <div className="error">{err}</div>}
          <div className="row">
            <div className="field"><label>Kod</label><input value={nextHint} disabled title="Kod avtomatik verilir" /></div>
            <div className="field" style={{ flexGrow: 2 }}><label>Ad</label><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required /></div>
            <div className="field"><label>Sifarişçi</label><input value={v.client} onChange={(e) => setV({ ...v, client: e.target.value })} /></div>
            <div className="field"><label>Status</label><select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })}>{PROJECT_STATUSES.map((s) => <option key={s} value={s}>{az(s)}</option>)}</select></div>
          </div>
          <button>Layihəni əlavə et</button>
        </form>
      )}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Kod</th><th>Ad</th><th className="hide-mobile">Sifarişçi</th><th>Status</th><th className="num">Büdcə (ƏDV-siz)</th><th className="num">Xərc (ƏDV-siz)</th><th className="num">Xərc ƏDV daxil</th><th className="num">Qalıq</th><th className="num">Büdcədən baha</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.project_id} className="clickable" onClick={() => nav(`/projects/${r.project_id}`)}>
              <td><Link to={`/projects/${r.project_id}`}>{r.code}</Link></td><td>{r.name}</td><td className="hide-mobile">{r.client}</td><td>{az(r.status)}</td>
              <td className="num">{azn(r.budget_net)}</td><td className="num">{azn(r.cost_net)}</td><td className="num">{azn(r.cost_gross)}</td>
              <td className="num" style={{ color: Number(r.budget_net) - Number(r.cost_net) < 0 ? 'var(--red)' : undefined }}>{Number(r.budget_net) ? azn(Number(r.budget_net) - Number(r.cost_net)) : '—'}</td>
              <td className="num">{Number(r.over_budget_lines) > 0 ? <span className="pill over">{r.over_budget_lines}</span> : 0}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={9} className="muted">Hələ layihə yoxdur.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  )
}
