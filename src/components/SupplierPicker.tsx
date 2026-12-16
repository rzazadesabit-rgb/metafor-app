import { useState } from 'react'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'
import { azError } from '../lib/labels'

export default function SupplierPicker({ value, onChange, required }: { value: string; onChange: (id: string) => void; required?: boolean }) {
  const { suppliers, reload } = useData()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [vat, setVat] = useState('')
  const [err, setErr] = useState('')

  async function add() {
    if (!name.trim()) return
    const { data, error } = await supabase.from('suppliers').insert({ name: name.trim(), vat_no: vat.trim() || null }).select().single()
    if (error) { setErr(azError(error)); return }
    await reload()
    onChange(data.id)
    setAdding(false); setName(''); setVat(''); setErr('')
  }

  if (adding) return (
    <div className="line-card">
      {err && <div className="error">{err}</div>}
      <div className="row">
        <div><label>Yeni təchizatçının adı</label><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
        <div><label>VÖEN</label><input value={vat} onChange={(e) => setVat(e.target.value)} /></div>
      </div>
      <div className="actions" style={{ marginTop: 8 }}>
        <button type="button" className="small" onClick={add}>Təchizatçını əlavə et</button>
        <button type="button" className="small secondary" onClick={() => setAdding(false)}>Ləğv et</button>
      </div>
    </div>
  )

  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <select value={value} onChange={(e) => onChange(e.target.value)} required={required}>
        <option value="">Təchizatçı seçin…</option>
        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <button type="button" className="secondary small" onClick={() => setAdding(true)} title="Yeni təchizatçı əlavə et">+ Yeni</button>
    </div>
  )
}
