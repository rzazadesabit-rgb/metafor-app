import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { PROJECT_STATUSES } from '../lib/types'
import { azn } from '../lib/format'

interface Summary { project_id: string; code: string; name: string; client: string | null; status: string; budget_net: number; cost_net: number; cost_gross: number; over_budget_lines: number; not_in_budget_lines: number }

export default function Projects() {
  const { isAdmin, reload } = useData()
  const [rows, setRows] = useState<Summary[]>([])
  const [adding, setAdding] = useState(false)
  const [v, setV] = useState({ code: '', name: '', client: '', status: 'Active' })
  const [err, setErr] = useState('')
  const load = () => supabase.from('project_summary').select('*').order('code').then(({ data }) => setRows(data ?? []))
  useEffect(() => { load() }, [])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('projects').insert({ code: v.code.trim(), name: v.name.trim(), client: v.client.trim() || null, status: v.status })
    if (error) { setErr(error.message); return }
    setAdding(false); setV({ code: '', name: '', client: '', status: 'Active' }); setErr(''); reload(); load()
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Projects</h1>
        {isAdmin && <button onClick={() => setAdding(!adding)}>+ New project</button>}
      </div>
      {adding && (
        <form className="card" onSubmit={add}>
          {err && <div className="error">{err}</div>}
          <div className="row">
            <div className="field"><label>Code</label><input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} placeholder="P-003" required /></div>
            <div className="field" style={{ flexGrow: 2 }}><label>Name</label><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required /></div>
            <div className="field"><label>Client</label><input value={v.client} onChange={(e) => setV({ ...v, client: e.target.value })} /></div>
            <div className="field"><label>Status</label><select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })}>{PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
          </div>
          <button>Add project</button>
        </form>
      )}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Code</th><th>Name</th><th className="hide-mobile">Client</th><th>Status</th><th className="num">Budget (net)</th><th className="num">Spent (net)</th><th className="num">Spent incl. VAT</th><th className="num">Remaining</th><th className="num">Over-budget items</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.project_id}>
              <td><Link to={`/projects/${r.project_id}`}>{r.code}</Link></td><td>{r.name}</td><td className="hide-mobile">{r.client}</td><td>{r.status}</td>
              <td className="num">{azn(r.budget_net)}</td><td className="num">{azn(r.cost_net)}</td><td className="num">{azn(r.cost_gross)}</td>
              <td className="num" style={{ color: Number(r.budget_net) - Number(r.cost_net) < 0 ? 'var(--red)' : undefined }}>{Number(r.budget_net) ? azn(Number(r.budget_net) - Number(r.cost_net)) : '—'}</td>
              <td className="num">{Number(r.over_budget_lines) > 0 ? <span className="pill over">{r.over_budget_lines}</span> : 0}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={9} className="muted">No projects yet.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  )
}
