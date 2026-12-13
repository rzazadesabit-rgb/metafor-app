import { createClient } from '@supabase/supabase-js'

// Production Supabase (self-hosted on Coolify). The anon key is public by design (data is protected by row-level security).
// Build variables VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY override these, e.g. for local development.
const DEFAULT_URL = 'https://supabasekong-lkmfgpzwp186hcdefubgiw0r.paas.atom15.com'
const DEFAULT_KEY = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJzdXBhYmFzZSIsImlhdCI6MTc5NzE4NDk4MCwiZXhwIjo0OTUyODU4NTgwLCJyb2xlIjoiYW5vbiJ9.qOn1GL8Z_ts02B-aIn_cyJ99oUBLq5ndBu8qJUkq-cs'

const url = (import.meta.env.VITE_SUPABASE_URL as string) || DEFAULT_URL
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || DEFAULT_KEY

export const supabase = createClient(url, key)
