import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { az, azError } from '../lib/labels'

export default function Team() {
  const { profiles, isAdmin, me, reload } = useData()
  const [err, setErr] = useState('')
  async function update(id: string, patch: Record<string, unknown>) {
    setErr('')
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setErr(azError(error)); else reload()
  }
  return (
    <div>
      <h1>Komanda</h1>
      {err && <div className="error">{err}</div>}
      {isAdmin && (
        <div className="card muted">
          <strong>Yeni işçi əlavə etmək:</strong> Supabase Studio-da <em>Authentication → Users → Add user → Create new user</em> açın,
          işçinin e-poçtunu və müvəqqəti parol yazın, "Auto Confirm User" qutusunu işarələyin. İşçi dərhal burada görünəcək, sonra aşağıda adını və telefonunu yazın.
        </div>
      )}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Ad</th><th>Telefon</th><th>Rol</th><th>Aktiv</th></tr></thead>
          <tbody>{profiles.map((p) => (
            <tr key={p.id}>
              <td>{isAdmin || p.id === me?.id ? <input defaultValue={p.full_name} onBlur={(e) => e.target.value !== p.full_name && update(p.id, { full_name: e.target.value })} /> : p.full_name}</td>
              <td>{isAdmin || p.id === me?.id ? <input defaultValue={p.phone ?? ''} onBlur={(e) => e.target.value !== (p.phone ?? '') && update(p.id, { phone: e.target.value || null })} /> : p.phone}</td>
              <td>{isAdmin && p.id !== me?.id ? <select value={p.role} onChange={(e) => update(p.id, { role: e.target.value })}><option value="employee">İşçi</option><option value="admin">Admin</option></select> : az(p.role)}</td>
              <td>{isAdmin && p.id !== me?.id ? <input type="checkbox" style={{ width: 'auto' }} checked={p.active} onChange={(e) => update(p.id, { active: e.target.checked })} /> : (p.active ? 'Bəli' : 'Xeyr')}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}
