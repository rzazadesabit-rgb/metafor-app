import { useState } from 'react'
import { supabase } from '../lib/supabase'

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
    if (error) setError(error.message)
    setBusy(false)
  }

  async function reset() {
    if (!email) { setError('Enter your email first.'); return }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/set-password' })
    if (error) setError(error.message); else setResetSent(true)
  }

  return (
    <div className="login card">
      <img src="/logo.svg" alt="Metafor" style={{ width: '100%', marginBottom: 12 }} />
      <p className="muted">Sign in with the email and password your admin set up for you.</p>
      {error && <div className="error">{error}</div>}
      {resetSent && <div className="notice">Check your email for a link to set a new password.</div>}
      <form onSubmit={submit}>
        <div className="field"><label>Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></div>
        <div className="field"><label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></div>
        <div className="actions">
          <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <a href="#" onClick={(e) => { e.preventDefault(); reset() }}>Forgot password?</a>
        </div>
      </form>
    </div>
  )
}
