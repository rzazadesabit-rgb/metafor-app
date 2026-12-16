import { Link } from 'react-router-dom'
import { Building2, ChevronRight, FileCheck2, FileSpreadsheet, Scale, ScanText, Truck, Users, Wallet, type LucideIcon } from 'lucide-react'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'

export default function More() {
  const { me, isAdmin } = useData()
  const links: [string, string, LucideIcon][] = [
    ['/payments', 'Ödənişlər', Wallet], ['/balances', 'Balanslar', Scale], ['/projects', 'Layihələr', Building2],
    ['/suppliers', 'Təchizatçılar', Truck], ['/pending', 'Təsdiq gözləyənlər', ScanText], ['/approvals', 'Dəyişiklik sorğuları', FileCheck2],
    ...(isAdmin ? ([['/team', 'Komanda', Users], ['/import', 'Exceldən idxal', FileSpreadsheet]] as [string, string, LucideIcon][]) : []),
  ]
  return (
    <div>
      <h1>Digər</h1>
      <div className="card menu-list">
        {links.map(([to, label, Icon]) => <Link key={to} to={to}><Icon />{label}<ChevronRight className="chev" /></Link>)}
      </div>
      <p className="muted">Daxil olan: {me?.full_name} {isAdmin ? '(admin)' : ''}</p>
      <button className="secondary" onClick={() => supabase.auth.signOut()}>Çıxış</button>
    </div>
  )
}
