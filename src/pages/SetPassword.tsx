import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { azError } from '../lib/labels'

export default function SetPassword() {
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const nav = useNavigate()
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) setMsg(azError(error)); else nav('/')
  }
  return (
    <div className="login card">
      <h1>Parolunuzu təyin edin</h1>
      {msg && <div className="error">{msg}</div>}
      <form onSubmit={save}>
        <div className="field"><label>Yeni parol (ən azı 8 simvol)</label><input type="password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
        <button>Parolu saxla</button>
      </form>
    </div>
  )
}
