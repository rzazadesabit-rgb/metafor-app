import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import Avatar from './Avatar'
import { Suspense, useEffect, useState } from 'react'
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

  return (
    <div className="app">
      <nav className="nav">
        <Link to="/" className="brand" aria-label="Ana səhifə"><img src="/logo.svg" alt="Metafor" /></Link>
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
        <NavLink to="/team"><Users />Komanda</NavLink>
        {isAdmin && <NavLink to="/import"><FileSpreadsheet />Exceldən idxal</NavLink>}
        <Link to="/profile" className="me" title="Profilim">
          <Avatar p={me} size={36} />
          <div><strong>{me?.full_name}</strong><br /><span>{me?.job_title || (isAdmin ? 'Admin' : 'İşçi')}</span></div>
        </Link>
      </nav>
      <main className="main">
        <div className="mobile-top"><Link to="/" aria-label="Ana səhifə"><img src="/logo.svg" alt="Metafor" /></Link><Link to="/profile" aria-label="Profilim"><Avatar p={me} size={34} /></Link></div>
        <Suspense fallback={<p className="muted">Yüklənir…</p>}><Outlet /></Suspense>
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
