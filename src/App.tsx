import { lazy, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { DataProvider, useData } from './lib/data'
import Layout from './components/Layout'
import Login from './pages/Login'
import BioLock from './components/BioLock'
import SetPassword from './pages/SetPassword'
import Home from './pages/Home'
import More from './pages/More'

// Pages other than Home load on first use, so the app opens faster on phones.
const Profile = lazy(() => import('./pages/Profile'))
const NewPurchase = lazy(() => import('./pages/NewPurchase'))
const PurchaseDetail = lazy(() => import('./pages/PurchaseDetail'))
const Payments = lazy(() => import('./pages/Payments'))
const PaymentForm = lazy(() => import('./pages/PaymentForm'))
const Balances = lazy(() => import('./pages/Balances'))
const Projects = lazy(() => import('./pages/Projects'))
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'))
const Suppliers = lazy(() => import('./pages/Suppliers'))
const Approvals = lazy(() => import('./pages/Approvals'))
const Team = lazy(() => import('./pages/Team'))
const ImportData = lazy(() => import('./pages/ImportData'))
const Pending = lazy(() => import('./pages/Pending'))
const Purchases = lazy(() => import('./pages/Purchases'))

function Gate() {
  const nav = useNavigate()
  // A password link (invite or 'forgot password') signs the user in: send them to set a password.
  useEffect(() => { const { data } = supabase.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') nav('/set-password') }); return () => data.subscription.unsubscribe() }, [nav])
  const { session, loading, me } = useData()
  if (loading) return <p style={{ padding: 20 }} className="muted">Yüklənir…</p>
  if (!session) return <Routes><Route path="*" element={<Login />} /></Routes>
  if (me && !me.active) return <div className="login card">Hesabınız deaktiv edilib. Adminə müraciət edin.</div>
  return (
    <BioLock userId={session.user.id}>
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
    </BioLock>
  )
}

export default function App() {
  return <DataProvider><BrowserRouter><Gate /></BrowserRouter></DataProvider>
}
