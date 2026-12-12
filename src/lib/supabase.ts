import { createClient } from '@supabase/supabase-js'

// Production Supabase project. The publishable key is public by design (data is protected by row-level security).
// Build variables VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY override these, e.g. for local development.
const DEFAULT_URL = 'https://kpuuzktnohgeehlgvtkg.supabase.co'
const DEFAULT_KEY = 'sb_publishable_5QqoBOFiD967gehTJ0IlCA_-0Pb-RbO'

const url = (import.meta.env.VITE_SUPABASE_URL as string) || DEFAULT_URL
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || DEFAULT_KEY

export const supabase = createClient(url, key)
