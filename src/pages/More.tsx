import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'

export default function More() {
  const { me, isAdmin } = useData()
  const links: [string, string][] = [
    ['/balances', 'Balanslar'], ['/projects', 'Layihələr'], ['/suppliers', 'Təchizatçılar'], ['/pending', 'Təsdiq gözləyənlər'], ['/approvals', 'Dəyişiklik sorğuları'],
    ...(isAdmin ? ([['/team', 'Komanda'], ['/import', 'Exceldən idxal']] as [string, string][]) : []),
  ]
  return (
    <div>
      <h1>Digər</h1>
      {links.map(([to, label]) => <Link key={to} to={to} className="card big-btn">{label}</Link>)}
      <p className="muted">Daxil olan: {me?.full_name} {isAdmin ? '(admin)' : ''}</p>
      <button className="secondary" onClick={() => supabase.auth.signOut()}>Çıxış</button>
    </div>
  )
}
