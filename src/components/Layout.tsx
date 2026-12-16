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
        <NavLink to="/" end>Ana səhifə</NavLink>
        <NavLink to="/purchases/new">+ Yeni alış</NavLink>
        <NavLink to="/purchases">Alışlar</NavLink>
        <NavLink to="/payments">Ödənişlər</NavLink>
        <NavLink to="/balances">Balanslar</NavLink>
        <NavLink to="/projects">Layihələr</NavLink>
        <NavLink to="/suppliers">Təchizatçılar</NavLink>
        <NavLink to="/approvals">Təsdiqlər{pending > 0 && <span className="badge">{pending}</span>}</NavLink>
        {isAdmin && <NavLink to="/team">Komanda</NavLink>}
        {isAdmin && <NavLink to="/import">Exceldən idxal</NavLink>}
        <div style={{ padding: '24px 18px', fontSize: '.85rem', color: 'var(--muted)' }}>
          {me?.full_name} {isAdmin ? '(admin)' : ''}<br />
          <a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut() }}>Çıxış</a>
        </div>
      </nav>
      <main className="main"><div className="mobile-top"><img src="/logo.svg" alt="Metafor" /></div><Outlet /></main>
      <nav className="bottom-nav">
        <NavLink to="/" end>Ana səhifə</NavLink>
        <NavLink to="/purchases">Alışlar</NavLink>
        <NavLink to="/purchases/new" className="plus">+</NavLink>
        <NavLink to="/payments">Ödənişlər</NavLink>
        <NavLink to="/more">Digər</NavLink>
      </nav>
    </div>
  )
}
