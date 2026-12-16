// Calls to the Metafor server (Coolify app "metafor-dropbox-sync") for things the browser can't do alone.
import { supabase } from './supabase'

export const SERVER_URL = ((import.meta.env.VITE_SERVER_URL as string) || 'https://n58aksu0senvwspmvduwrwwb.paas.atom15.com').replace(/\/$/, '')

export async function serverCall<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession()
  let r: Response
  try {
    r = await fetch(`${SERVER_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch { throw new Error('Serverə qoşulmaq olmadı. İnterneti yoxlayın.') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((j as { error?: string }).error || `Server xətası (${r.status})`)
  return j as T
}
