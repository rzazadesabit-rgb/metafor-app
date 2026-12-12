import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export default function SetPassword() {
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const nav = useNavigate()
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) setMsg(error.message); else nav('/')
  }
  return (
    <div className="login card">
      <h1>Set your password</h1>
      {msg && <div className="error">{msg}</div>}
      <form onSubmit={save}>
        <div className="field"><label>New password (at least 8 characters)</label><input type="password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
        <button>Save password</button>
      </form>
    </div>
  )
}
