import Profile from './pages/Profile'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { DataProvider, useData } from './lib/data'
import Layout from './components/Layout'
import Login from './pages/Login'
import SetPassword from './pages/SetPassword'
import Home from './pages/Home'
import NewPurchase from './pages/NewPurchase'
import Purchases from './pages/Purchases'
import PurchaseDetail from './pages/PurchaseDetail'
import Payments from './pages/Payments'
import PaymentForm from './pages/PaymentForm'
import Balances from './pages/Balances'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import Suppliers from './pages/Suppliers'
import Approvals from './pages/Approvals'
import Team from './pages/Team'
import ImportData from './pages/ImportData'
import More from './pages/More'
import Pending from './pages/Pending'

function Gate() {
  const { session, loading, me } = useData()
  if (loading) return <p style={{ padding: 20 }} className="muted">Yüklənir…</p>
  if (!session) return <Routes><Route path="*" element={<Login />} /></Routes>
  if (me && !me.active) return <div className="login card">Hesabınız deaktiv edilib. Adminə müraciət edin.</div>
  return (
    <Routes>
      <Route path="/set-password" element={<SetPassword />} />
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="purchases" element={<Purchases />} />
        <Route path="purchases/new" element={<NewPurchase />} />
        <Route path="purchases/:id" element={<PurchaseDetail />} />
        <Route path="payments" element={<Payments />} />
        <Route path="payments/new" element={<PaymentForm />} />
        <Route path="payments/:id" element={<PaymentForm />} />
        <Route path="balances" element={<Balances />} />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/:id" element={<ProjectDetail />} />
        <Route path="suppliers" element={<Suppliers />} />
        <Route path="pending" element={<Pending />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="team" element={<Team />} />
        <Route path="import" element={<ImportData />} />
        <Route path="more" element={<More />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return <DataProvider><BrowserRouter><Gate /></BrowserRouter></DataProvider>
}
