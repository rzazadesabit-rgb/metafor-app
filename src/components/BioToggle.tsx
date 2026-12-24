import { useEffect, useState } from 'react'
import { FingerprintPattern as Fingerprint } from 'lucide-react'
import { bioEnabled, bioSupported, disableBio, enableBio } from '../lib/biometric'

export default function BioToggle({ userId, name }: { userId: string; name: string }) {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [on, setOn] = useState(() => bioEnabled(userId))
  const [err, setErr] = useState('')
  useEffect(() => { bioSupported().then(setSupported) }, [])
  if (supported === null) return null
  if (!supported) return <p className="muted" style={{ margin: 0 }}>Bu cihaz barmaq izi və ya Face ID ilə açmanı dəstəkləmir.</p>
  async function turnOn() {
    setErr('')
    try { await enableBio(userId, name); setOn(true) } catch { setErr('Barmaq izi qeydə alınmadı. Telefonda ekran kilidi (barmaq izi və ya Face ID) qurulub-qurulmadığını yoxlayın.') }
  }
  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>{on
        ? 'Bu cihazda app barmaq izi və ya Face ID ilə açılır. App 5 dəqiqədən çox arxa planda qalanda yenidən kilidlənir.'
        : 'App-ı hər açanda barmaq izi və ya Face ID soruşulsun. Yalnız bu cihaza aiddir.'}</p>
      {err && <div className="error">{err}</div>}
      <div className="actions" style={{ margin: 0 }}>
        {on
          ? <button className="secondary" onClick={() => { disableBio(userId); setOn(false) }}>Söndür</button>
          : <button onClick={() => void turnOn()}><Fingerprint />Barmaq izi ilə açmanı aktiv et</button>}
      </div>
    </div>
  )
}
