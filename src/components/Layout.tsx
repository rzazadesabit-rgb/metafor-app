import { NavLink, Outlet } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'

export default function Layout() {
  const { me, isAdmin } = useData()
  const [pending, setPending] = useState(0)

  useEffect(() => {
    if (!isAdmin) return
    supabase.from('edit_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')
      .then(({ count }) => setPending(count ?? 0))
  }, [isAdmin])

  return (
    <div className="app">
      <nav className="nav">
        <div className="brand"><img src="/logo.svg" alt="Metafor" /></div>
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/purchases/new">+ New purchase</NavLink>
        <NavLink to="/purchases">Purchases</NavLink>
        <NavLink to="/payments">Payments</NavLink>
        <NavLink to="/balances">Balances</NavLink>
        <NavLink to="/projects">Projects</NavLink>
        <NavLink to="/suppliers">Suppliers</NavLink>
        <NavLink to="/approvals">Approvals{pending > 0 && <span className="badge">{pending}</span>}</NavLink>
        {isAdmin && <NavLink to="/team">Team</NavLink>}
        {isAdmin && <NavLink to="/import">Import Excel</NavLink>}
        <div style={{ padding: '24px 18px', fontSize: '.85rem', color: 'var(--muted)' }}>
          {me?.full_name} {isAdmin ? '(admin)' : ''}<br />
          <a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut() }}>Sign out</a>
        </div>
      </nav>
      <main className="main"><div className="mobile-top"><img src="/logo.svg" alt="Metafor" /></div><Outlet /></main>
      <nav className="bottom-nav">
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/purchases">Purchases</NavLink>
        <NavLink to="/purchases/new" className="plus">+</NavLink>
        <NavLink to="/payments">Payments</NavLink>
        <NavLink to="/more">More</NavLink>
      </nav>
    </div>
  )
}
