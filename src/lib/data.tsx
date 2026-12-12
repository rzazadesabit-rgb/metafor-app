import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { BudgetItem, Profile, Project, Supplier } from './types'

interface Ctx {
  session: Session | null
  me: Profile | null
  isAdmin: boolean
  projects: Project[]
  suppliers: Supplier[]
  profiles: Profile[]
  budget: BudgetItem[]
  loading: boolean
  reload: () => Promise<void>
}

const DataContext = createContext<Ctx | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [me, setMe] = useState<Profile | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [budget, setBudget] = useState<BudgetItem[]>([])
  const [loading, setLoading] = useState(true)
  const loadedOnce = useRef(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const reload = useCallback(async () => {
    if (!session) { setLoading(false); loadedOnce.current = false; return }
    if (!loadedOnce.current) setLoading(true)
    const [pr, su, pf, bu] = await Promise.all([
      supabase.from('projects').select('*').order('code'),
      supabase.from('suppliers').select('*').order('name'),
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('budget_items').select('*').order('item_code'),
    ])
    setProjects(pr.data ?? [])
    setSuppliers(su.data ?? [])
    setProfiles(pf.data ?? [])
    setBudget(bu.data ?? [])
    setMe((pf.data ?? []).find((p) => p.id === session.user.id) ?? null)
    setLoading(false)
    loadedOnce.current = true
  }, [session])

  useEffect(() => { if (authReady) reload() }, [authReady, reload])

  return (
    <DataContext.Provider value={{
      session, me, isAdmin: me?.role === 'admin', projects, suppliers, profiles, budget,
      loading: !authReady || loading, reload,
    }}>
      {children}
    </DataContext.Provider>
  )
}

export function useData() {
  const c = useContext(DataContext)
  if (!c) throw new Error('useData outside DataProvider')
  return c
}
