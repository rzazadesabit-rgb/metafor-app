import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'
import { Building2, FileCheck2, FileSpreadsheet, LayoutDashboard, Menu, Plus, Scale, ScanText, ShoppingCart, Truck, Users, Wallet } from 'lucide-react'

export default function Layout() {
  const { me, isAdmin } = useData()
  const [pending, setPending] = useState(0)
  const [drafts, setDrafts] = useState(0)
  const loc = useLocation()

  useEffect(() => {
    if (!isAdmin) return
    supabase.from('edit_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')
      .then(({ count }) => setPending(count ?? 0))
  }, [isAdmin])

  useEffect(() => {
    supabase.from('purchases').select('id', { count: 'exact', head: true }).neq('status', 'confirmed')
      .then(({ count }) => setDrafts(count ?? 0))
  }, [loc.pathname])

  const initials = (me?.full_name ?? '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div className="app">
      <nav className="nav">
        <div className="brand"><img src="/logo.svg" alt="Metafor" /></div>
        <NavLink to="/purchases/new" className="cta"><Plus />Yeni alış</NavLink>
        <NavLink to="/" end><LayoutDashboard />Ana səhifə</NavLink>
        <NavLink to="/pending"><ScanText />Təsdiq gözləyir{drafts > 0 && <span className="badge">{drafts}</span>}</NavLink>
        <NavLink to="/purchases"><ShoppingCart />Alışlar</NavLink>
        <NavLink to="/payments"><Wallet />Ödənişlər</NavLink>
        <NavLink to="/balances"><Scale />Balanslar</NavLink>
        <div className="group">Məlumatlar</div>
        <NavLink to="/projects"><Building2 />Layihələr</NavLink>
        <NavLink to="/suppliers"><Truck />Təchizatçılar</NavLink>
        <NavLink to="/approvals"><FileCheck2 />Dəyişiklik sorğuları{pending > 0 && <span className="badge">{pending}</span>}</NavLink>
        {isAdmin && <NavLink to="/team"><Users />Komanda</NavLink>}
        {isAdmin && <NavLink to="/import"><FileSpreadsheet />Exceldən idxal</NavLink>}
        <div className="me">
          <span className="avatar">{initials}</span>
          <div>{me?.full_name}{isAdmin ? ' · admin' : ''}<br />
            <a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut() }}>Çıxış</a></div>
        </div>
      </nav>
      <main className="main">
        <div className="mobile-top"><img src="/logo.svg" alt="Metafor" /><span className="avatar">{initials}</span></div>
        <Outlet />
      </main>
      <nav className="bottom-nav">
        <NavLink to="/" end><LayoutDashboard />Ana səhifə</NavLink>
        <NavLink to="/pending"><ScanText />Təsdiq{drafts > 0 && <span className="badge">{drafts}</span>}</NavLink>
        <NavLink to="/purchases/new" className="plus" aria-label="Yeni alış"><span className="fab"><Plus /></span></NavLink>
        <NavLink to="/purchases" end><ShoppingCart />Alışlar</NavLink>
        <NavLink to="/more"><Menu />Digər</NavLink>
      </nav>
    </div>
  )
}
