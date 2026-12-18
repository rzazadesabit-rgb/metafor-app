import { useEffect, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { disablePush, enablePush, pushState, testPush, type PushState } from '../lib/push'
import { azError } from '../lib/labels'

const TEXT: Record<PushState, string> = {
  on: 'Bu cihazda bildirişlər açıqdır. Aşağıda hansı xəbərlərin gələcəyini seçin.',
  off: 'Yeni faktura yüklənəndə və ya mal büdcədən baha alınanda bu cihaza bildiriş gəlsin.',
  denied: 'Bildirişlər brauzerdə bloklanıb. Brauzerin sayt ayarlarından "Bildirişlər"-ə icazə verin.',
  'needs-install': 'iPhone-da bildiriş üçün əvvəlcə app-ı ana ekrana əlavə edin (Safari → Paylaş → "Ana ekrana əlavə et"), sonra app-ı ikonundan açıb buranı yenidən açın.',
  unsupported: 'Bu brauzer bildirişləri dəstəkləmir.',
}

export default function PushToggle({ compact = false, onChange }: { compact?: boolean; onChange?: (s: PushState) => void }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('')
  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')) }, [])
  useEffect(() => { if (state) onChange?.(state) }, [state, onChange])
  if (!state) return null
  async function run(f: () => Promise<PushState>) {
    setBusy(true); setErr(''); setMsg('')
    try { setState(await f()) } catch (x) { setErr(azError(x)) } finally { setBusy(false) }
  }
  return (
    <div>
      {!compact && <p className="muted" style={{ marginTop: 0 }}>{TEXT[state]}</p>}
      {err && <div className="error">{err}</div>}
      {msg && <div className="notice">{msg}</div>}
      <div className="actions" style={{ margin: 0 }}>
        {state === 'off' && <button disabled={busy} onClick={() => run(enablePush)}><Bell />{busy ? 'Gözləyin…' : 'Bildirişləri aç'}</button>}
        {state === 'on' && <>
          <button className="secondary" disabled={busy} onClick={async () => { setErr(''); try { const r = await testPush(); setMsg(r.sent ? 'Sınaq bildirişi göndərildi.' : 'Göndərilmədi: bu cihaz tapılmadı, bildirişləri bağlayıb yenidən açın.') } catch (x) { setErr(azError(x)) } }}><Bell />Sınaq bildirişi</button>
          <button className="secondary" disabled={busy} onClick={() => run(disablePush)}><BellOff />Bağla</button>
        </>}
      </div>
    </div>
  )
}
