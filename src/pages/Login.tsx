import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { azError } from '../lib/labels'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(azError(error))
    else sessionStorage.setItem('metafor-just-signed-in', '1') // no fingerprint prompt right after a password sign-in
    setBusy(false)
  }

  async function reset() {
    if (!email) { setError('Əvvəlcə e-poçtunuzu yazın.'); return }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/set-password' })
    if (error) setError(azError(error)); else setResetSent(true)
  }

  return (
    <div className="login card">
      <img src="/logo.svg" alt="Metafor" style={{ width: '100%', marginBottom: 12 }} />
      <p className="muted">Admin tərəfindən sizə verilən e-poçt və parolla daxil olun.</p>
      {error && <div className="error">{error}</div>}
      {resetSent && <div className="notice">Yeni parol təyin etmək üçün e-poçtunuza link göndərildi.</div>}
      <form onSubmit={submit}>
        <div className="field"><label>E-poçt</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></div>
        <div className="field"><label>Parol</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></div>
        <div className="actions">
          <button disabled={busy}>{busy ? 'Daxil olunur…' : 'Daxil ol'}</button>
          <a href="#" onClick={(e) => { e.preventDefault(); reset() }}>Parolu unutmusunuz?</a>
        </div>
      </form>
    </div>
  )
}
