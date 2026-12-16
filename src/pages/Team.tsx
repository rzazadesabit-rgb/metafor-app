import { useState } from 'react'
import { Link } from 'react-router-dom'
import { KeyRound, Phone, UserPlus } from 'lucide-react'
import { serverCall } from '../lib/server'
import InviteLink from '../components/InviteLink'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { az, azError } from '../lib/labels'
import Avatar from '../components/Avatar'

export default function Team() {
  const { profiles, isAdmin, me, reload } = useData()
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [v, setV] = useState({ full_name: '', email: '', job_title: '', phone: '', role: 'employee' })
  const [link, setLink] = useState<{ name: string; link: string } | null>(null)

  async function invite(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const r = await serverCall<{ link: string }>('/admin/invite', v)
      setLink({ name: v.full_name, link: r.link }); setAdding(false)
      setV({ full_name: '', email: '', job_title: '', phone: '', role: 'employee' }); reload()
    } catch (x) { setErr(azError(x)) } finally { setBusy(false) }
  }
  async function newLink(id: string, name: string) {
    setErr('')
    try { const r = await serverCall<{ link: string }>('/admin/link', { user_id: id }); setLink({ name, link: r.link }) } catch (x) { setErr(azError(x)) }
  }
  async function update(id: string, patch: Record<string, unknown>) {
    setErr('')
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setErr(azError(error)); else reload()
  }
  const list = [...profiles].sort((a, b) => Number(b.active) - Number(a.active) || a.full_name.localeCompare(b.full_name, 'az'))
  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Komanda</h1>
        {isAdmin && !adding && <button onClick={() => { setAdding(true); setLink(null) }}><UserPlus />İşçi əlavə et</button>}
      </div>
      {err && <div className="error">{err}</div>}
      {link && <InviteLink name={link.name} link={link.link} onClose={() => setLink(null)} />}
      {adding && (
        <form className="card" onSubmit={invite}>
          <div className="row">
            <div className="field" style={{ flexGrow: 2 }}><label>Ad və soyad</label><input value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} required /></div>
            <div className="field" style={{ flexGrow: 2 }}><label>E-poçt (giriş üçün)</label><input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} required /></div>
          </div>
          <div className="row">
            <div className="field"><label>Vəzifə</label><input value={v.job_title} onChange={(e) => setV({ ...v, job_title: e.target.value })} placeholder="Məs. Usta" /></div>
            <div className="field"><label>Telefon</label><input type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></div>
            <div className="field"><label>Rol</label><select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}><option value="employee">İşçi</option><option value="admin">Admin</option></select></div>
          </div>
          <p className="muted">Əlavə edəndən sonra işçi üçün giriş linki yaranacaq. Onu WhatsApp ilə göndərəcəksiniz, işçi linki açıb öz parolunu təyin edəcək.</p>
          <div className="actions"><button disabled={busy}>{busy ? 'Gözləyin…' : 'Əlavə et və link yarat'}</button><button type="button" className="secondary" onClick={() => setAdding(false)}>Ləğv et</button></div>
        </form>
      )}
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
                  <button type="button" className="link-btn" title="Parolunu unudubsa, yeni giriş linki yaradın" onClick={() => newLink(p.id, p.full_name)}><KeyRound size={14} />Giriş linki</button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
