import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { azError } from '../lib/labels'

export default function Suppliers() {
  const { suppliers, isAdmin, reload } = useData()
  const [v, setV] = useState({ name: '', vat_no: '', phone: '' })
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')

  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const { error } = await supabase.from('suppliers').insert({ name: v.name.trim(), vat_no: v.vat_no.trim() || null, phone: v.phone.trim() || null })
    if (error) { setErr(azError(error)); return }
    setV({ name: '', vat_no: '', phone: '' }); reload()
  }
  async function update(id: string, field: string, value: string) {
    const { error } = await supabase.from('suppliers').update({ [field]: value || null }).eq('id', id)
    if (error) setErr(azError(error)); else reload()
  }
  const shown = suppliers.filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <div>
      <h1>Təchizatçılar</h1>
      {err && <div className="error">{err}</div>}
      <form className="card row" onSubmit={add} style={{ alignItems: 'flex-end' }}>
        <div style={{ flexGrow: 2 }}><label>Ad</label><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required /></div>
        <div><label>VÖEN</label><input value={v.vat_no} onChange={(e) => setV({ ...v, vat_no: e.target.value })} /></div>
        <div><label>Telefon</label><input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></div>
        <div style={{ flexGrow: 0 }}><button>Təchizatçı əlavə et</button></div>
      </form>
      <input placeholder="Təchizatçı axtar…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Ad</th><th>VÖEN</th><th>Telefon</th></tr></thead>
          <tbody>{shown.map((s) => (
            <tr key={s.id}>
              <td>{isAdmin ? <input defaultValue={s.name} onBlur={(e) => e.target.value !== s.name && update(s.id, 'name', e.target.value)} /> : s.name}</td>
              <td>{isAdmin ? <input defaultValue={s.vat_no ?? ''} onBlur={(e) => e.target.value !== (s.vat_no ?? '') && update(s.id, 'vat_no', e.target.value)} /> : s.vat_no}</td>
              <td>{isAdmin ? <input defaultValue={s.phone ?? ''} onBlur={(e) => e.target.value !== (s.phone ?? '') && update(s.id, 'phone', e.target.value)} /> : s.phone ? <a href={`tel:${s.phone}`}>{s.phone}</a> : ''}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}
