import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'

export default function More() {
  const { me, isAdmin } = useData()
  const links: [string, string][] = [
    ['/balances', 'Balances'], ['/projects', 'Projects'], ['/suppliers', 'Suppliers'], ['/approvals', 'Approvals'],
    ...(isAdmin ? ([['/team', 'Team'], ['/import', 'Import Excel']] as [string, string][]) : []),
  ]
  return (
    <div>
      <h1>More</h1>
      {links.map(([to, label]) => <Link key={to} to={to} className="card big-btn">{label}</Link>)}
      <p className="muted">Signed in as {me?.full_name} {isAdmin ? '(admin)' : ''}</p>
      <button className="secondary" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  )
}
