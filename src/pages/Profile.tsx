import { useState } from 'react'
import { Camera, LogOut, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { az, azError } from '../lib/labels'
import Avatar from '../components/Avatar'
import PushToggle from '../components/PushToggle'
import BioToggle from '../components/BioToggle'
import ThemeToggle from '../components/ThemeToggle'
import BackupStatus from '../components/BackupStatus'

// Square-crop and shrink the photo before upload (max 400 px, JPEG).
async function squarePhoto(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const side = Math.min(img.width, img.height)
  const out = Math.min(400, side)
  const c = document.createElement('canvas'); c.width = out; c.height = out
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out)
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Şəkil oxuna bilmədi'))), 'image/jpeg', 0.85))
}

export default function Profile() {
  const { me, session, reload, isAdmin } = useData()
  const [v, setV] = useState({ full_name: me?.full_name ?? '', job_title: me?.job_title ?? '', phone: me?.phone ?? '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  if (!me) return null

  async function setNotify(col: 'notify_uploads' | 'notify_over_budget', on: boolean) {
    setErr('')
    const { error } = await supabase.from('profiles').update({ [col]: on }).eq('id', me!.id)
    if (error) setErr(azError(error)); else reload()
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('')
    if (!v.full_name.trim()) { setErr('Ad boş ola bilməz.'); return }
    const { error } = await supabase.from('profiles').update({ full_name: v.full_name.trim(), job_title: v.job_title.trim() || null, phone: v.phone.trim() || null }).eq('id', me!.id)
    if (error) setErr(azError(error)); else { setMsg('Yadda saxlanıldı.'); reload() }
  }

  async function upload(file?: File) {
    if (!file) return
    setErr(''); setMsg(''); setBusy(true)
    try {
      const blob = await squarePhoto(file)
      const path = `${me!.id}/avatar.jpg`
      const up = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
      if (up.error) throw up.error
      const url = `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
      const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', me!.id)
      if (error) throw error
      setMsg('Şəkil yeniləndi.'); reload()
    } catch (x) { setErr(azError(x)) } finally { setBusy(false) }
  }

  async function removePhoto() {
    setErr(''); setMsg('')
    await supabase.storage.from('avatars').remove([`${me!.id}/avatar.jpg`])
    const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', me!.id)
    if (error) setErr(azError(error)); else reload()
  }

  return (
    <div style={{ maxWidth: 640 }}>
      <h1>Profilim</h1>
      {err && <div className="error">{err}</div>}
      {msg && <div className="notice">{msg}</div>}
      <div className="card profile-photo">
        <Avatar p={me} size={96} />
        <div>
          <div className="profile-name">{me.full_name}</div>
          <div className="muted">{session?.user.email} · {az(me.role)}</div>
          <div className="actions">
            <label className="btn secondary" style={{ margin: 0 }}><Camera />{busy ? 'Yüklənir…' : me.avatar_url ? 'Şəkli dəyiş' : 'Şəkil yüklə'}
              <input type="file" accept="image/*" style={{ display: 'none' }} disabled={busy} onChange={(e) => upload(e.target.files?.[0])} /></label>
            {me.avatar_url && <button type="button" className="secondary" onClick={removePhoto}><Trash2 />Şəkli sil</button>}
          </div>
        </div>
      </div>
      <form className="card" onSubmit={save}>
        <div className="field"><label>Ad və soyad</label><input value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} placeholder="Məs. Sabit Rzazadə" /></div>
        <div className="field"><label>Vəzifə</label><input value={v.job_title} onChange={(e) => setV({ ...v, job_title: e.target.value })} placeholder="Məs. Layihə rəhbəri" /></div>
        <div className="field"><label>Telefon</label><input type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} placeholder="+994 50 000 00 00" /></div>
        <div className="actions"><button>Yadda saxla</button></div>
      </form>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Bildirişlər</h2>
        <PushToggle />
        <div className="notif-choices">
          <p className="muted" style={{ margin: '12px 0 6px' }}>Hansı hallarda bildiriş gəlsin?</p>
          <label className="check"><input type="checkbox" checked={me.notify_uploads !== false} onChange={(e) => setNotify('notify_uploads', e.target.checked)} /> Yeni faktura və ya qəbz yüklənəndə</label>
          <label className="check"><input type="checkbox" checked={me.notify_over_budget !== false} onChange={(e) => setNotify('notify_over_budget', e.target.checked)} /> Mal büdcədən baha alınanda</label>
          <p className="muted" style={{ margin: '6px 0 0', fontSize: '.8rem' }}>Geri qaytarılan sənədləriniz barədə bildiriş həmişə gəlir.</p>
        </div>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Görünüş</h2>
        <ThemeToggle />
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Barmaq izi ilə açma</h2>
        <BioToggle userId={me.id} name={me.full_name ?? ''} />
      </div>
      {isAdmin && <BackupStatus />}
      <button className="secondary" onClick={() => supabase.auth.signOut()}><LogOut />Çıxış</button>
    </div>
  )
}
