import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'

export default function Team() {
  const { profiles, isAdmin, me, reload } = useData()
  const [err, setErr] = useState('')
  async function update(id: string, patch: Record<string, unknown>) {
    setErr('')
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setErr(error.message); else reload()
  }
  return (
    <div>
      <h1>Team</h1>
      {err && <div className="error">{err}</div>}
      {isAdmin && (
        <div className="card muted">
          <strong>Adding a new employee:</strong> in your Supabase project open <em>Authentication → Users → Add user → Create new user</em>,
          enter their email and a temporary password, and tick "Auto confirm user". They appear here right away; then set their name and phone below.
        </div>
      )}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Name</th><th>Phone</th><th>Role</th><th>Active</th></tr></thead>
          <tbody>{profiles.map((p) => (
            <tr key={p.id}>
              <td>{isAdmin || p.id === me?.id ? <input defaultValue={p.full_name} onBlur={(e) => e.target.value !== p.full_name && update(p.id, { full_name: e.target.value })} /> : p.full_name}</td>
              <td>{isAdmin || p.id === me?.id ? <input defaultValue={p.phone ?? ''} onBlur={(e) => e.target.value !== (p.phone ?? '') && update(p.id, { phone: e.target.value || null })} /> : p.phone}</td>
              <td>{isAdmin && p.id !== me?.id ? <select value={p.role} onChange={(e) => update(p.id, { role: e.target.value })}><option value="employee">Employee</option><option value="admin">Admin</option></select> : p.role}</td>
              <td>{isAdmin && p.id !== me?.id ? <input type="checkbox" style={{ width: 'auto' }} checked={p.active} onChange={(e) => update(p.id, { active: e.target.checked })} /> : (p.active ? 'Yes' : 'No')}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}
