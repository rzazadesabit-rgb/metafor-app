import { Link } from 'react-router-dom'
import { Building2, ChevronRight, FileCheck2, FileSpreadsheet, Scale, ScanText, Truck, Users, Wallet, type LucideIcon } from 'lucide-react'
import Avatar from '../components/Avatar'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'

export default function More() {
  const { me, isAdmin } = useData()
  const links: [string, string, LucideIcon][] = [
    ['/payments', 'Ödənişlər', Wallet], ['/balances', 'Balanslar', Scale], ['/projects', 'Layihələr', Building2],
    ['/suppliers', 'Təchizatçılar', Truck], ['/pending', 'Təsdiq gözləyənlər', ScanText], ['/approvals', 'Dəyişiklik sorğuları', FileCheck2], ['/team', 'Komanda', Users],
    ...(isAdmin ? ([['/import', 'Exceldən idxal', FileSpreadsheet]] as [string, string, LucideIcon][]) : []),
  ]
  return (
    <div>
      <h1>Digər</h1>
      <Link to="/profile" className="card hello" style={{ marginBottom: 14 }}><Avatar p={me} size={52} /><div><strong>{me?.full_name}</strong><div className="muted">{me?.job_title || (isAdmin ? 'Admin' : 'İşçi')} · Profilim</div></div></Link>
      <div className="card menu-list">
        {links.map(([to, label, Icon]) => <Link key={to} to={to}><Icon />{label}<ChevronRight className="chev" /></Link>)}
      </div>
      <button className="secondary" onClick={() => supabase.auth.signOut()}>Çıxış</button>
      <p className="muted" style={{ textAlign: 'center', marginTop: 24, fontSize: 13 }}>Versiya {__APP_VERSION__}</p>
    </div>
  )
}
