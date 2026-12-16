import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Phone } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { az, azError } from '../lib/labels'
import Avatar from '../components/Avatar'

export default function Team() {
  const { profiles, isAdmin, me, reload } = useData()
  const [err, setErr] = useState('')
  async function update(id: string, patch: Record<string, unknown>) {
    setErr('')
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setErr(azError(error)); else reload()
  }
  const list = [...profiles].sort((a, b) => Number(b.active) - Number(a.active) || a.full_name.localeCompare(b.full_name, 'az'))
  return (
    <div>
      <h1>Komanda</h1>
      {err && <div className="error">{err}</div>}
      <div className="team-grid">
        {list.filter((p) => isAdmin || p.active).map((p) => (
          <div key={p.id} className={`card team-card${p.active ? '' : ' inactive'}`}>
            <Avatar p={p} size={64} />
            <div className="who">
              <strong>{p.full_name || '—'}{p.id === me?.id && <span className="muted"> (siz)</span>}</strong>
              <div className="muted">{p.job_title || az(p.role)}</div>
              {p.phone && <a href={`tel:${p.phone.replace(/\s/g, '')}`}><Phone size={14} style={{ verticalAlign: '-2px' }} /> {p.phone}</a>}
              {p.id === me?.id && <div><Link to="/profile">Profili dəyiş</Link></div>}
              {isAdmin && p.id !== me?.id && (
                <div className="actions" style={{ marginTop: 6, gap: 8 }}>
                  <select value={p.role} style={{ width: 'auto' }} onChange={(e) => update(p.id, { role: e.target.value })}><option value="employee">İşçi</option><option value="admin">Admin</option></select>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={p.active} onChange={(e) => update(p.id, { active: e.target.checked })} />Aktiv</label>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      {isAdmin && (
        <div className="card muted" style={{ marginTop: 18 }}>
          <strong>Yeni işçi əlavə etmək:</strong> Supabase Studio-da <em>Authentication → Users → Add user → Create new user</em> açın,
          işçinin e-poçtunu və müvəqqəti parol yazın, "Auto Confirm User" qutusunu işarələyin. İşçi daxil olandan sonra öz adını, telefonunu və şəklini <em>Profilim</em> səhifəsində yazır.
        </div>
      )}
    </div>
  )
}
