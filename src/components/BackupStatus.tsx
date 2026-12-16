import { useEffect, useState } from 'react'
import { DatabaseBackup } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { serverCall } from '../lib/server'
import { azError } from '../lib/labels'

export interface Backup { ok: boolean; at: string; date?: string; path?: string; size?: number; error?: string }

export function useBackup() {
  const [b, setB] = useState<Backup | null | undefined>(undefined)
  const load = () => supabase.from('system_status').select('value').eq('key', 'backup').maybeSingle().then(({ data }) => setB((data?.value as Backup) ?? null))
  useEffect(() => { load() }, [])
  return { backup: b, reload: load }
}

// A backup is a problem if the last one failed or the last good one is older than 36 hours.
export const backupProblem = (b: Backup | null | undefined) => !!b && (!b.ok || Date.now() - new Date(b.at).getTime() > 36 * 3600e3)

const when = (iso: string) => new Date(iso).toLocaleString('az-AZ', { timeZone: 'Asia/Baku', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function BackupStatus() {
  const { backup, reload } = useBackup()
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  if (backup === undefined) return null
  return (
    <div className="card">
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}><DatabaseBackup size={20} />Ehtiyat nüsxə</h2>
      {err && <div className="error">{err}</div>}
      {!backup && <p className="muted">Hələ ehtiyat nüsxə alınmayıb. Hər gecə saat 03:00-da avtomatik alınır.</p>}
      {backup?.ok && <p className="muted">Son nüsxə: <strong>{when(backup.at)}</strong> · {(Number(backup.size ?? 0) / 1024 / 1024).toFixed(1)} MB · Dropbox: {backup.path}</p>}
      {backup && !backup.ok && <div className="error">Son cəhd alınmadı ({when(backup.at)}): {backup.error}</div>}
      <p className="muted">Hər gecə 03:00-da bütün məlumatlar Dropbox-a ("Metafor App Ehtiyat" qovluğu) yazılır, son 30 gün saxlanır.</p>
      <button className="secondary" disabled={busy} onClick={async () => { setBusy(true); setErr(''); try { await serverCall('/admin/backup', {}); await reload() } catch (x) { setErr(azError(x)) } finally { setBusy(false) } }}>{busy ? 'Alınır…' : 'İndi ehtiyat nüsxə al'}</button>
    </div>
  )
}
