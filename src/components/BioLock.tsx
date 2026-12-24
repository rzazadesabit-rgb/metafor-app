import { useEffect, useRef, useState } from 'react'
import { FingerprintPattern as Fingerprint } from 'lucide-react'
import { bioEnabled, unlockBio, watchBackground } from '../lib/biometric'
import { supabase } from '../lib/supabase'

// Covers the app until the fingerprint / Face ID check passes. Locks on open and after 5 min in the background.
export default function BioLock({ userId, children }: { userId: string; children: React.ReactNode }) {
  const [locked, setLocked] = useState(() => bioEnabled(userId) && !sessionStorage.getItem('metafor-just-signed-in'))
  const [failed, setFailed] = useState(false) // shown only after a tap: some phones refuse the automatic first try
  const trying = useRef(false)

  async function tryUnlock(tapped: boolean) {
    if (trying.current) return
    trying.current = true; setFailed(false)
    const ok = await unlockBio(userId)
    trying.current = false
    if (ok) setLocked(false); else if (tapped) setFailed(true)
  }

  useEffect(() => watchBackground(() => { if (bioEnabled(userId)) setLocked(true) }), [userId])
  useEffect(() => { if (locked) void tryUnlock(false) }, [locked]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!locked) return <>{children}</>
  return (
    <div className="login card bio-lock">
      <img src="/logo.svg" alt="Metafor" style={{ height: 40, marginBottom: 16 }} />
      <p>App kilidlidir. Açmaq üçün barmaq izinizi və ya üzünüzü təsdiqləyin.</p>
      {failed && <div className="error">Təsdiq alınmadı. Yenidən cəhd edin.</div>}
      <button className="big-btn" onClick={() => void tryUnlock(true)}><Fingerprint />Barmaq izi ilə aç</button>
      <button className="secondary" style={{ width: '100%', marginTop: 8 }} onClick={() => supabase.auth.signOut()}>Parolla daxil ol</button>
    </div>
  )
}
