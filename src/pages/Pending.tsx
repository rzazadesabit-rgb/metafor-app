import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { Purchase } from '../lib/types'
import { azn, fmtDate } from '../lib/format'
import { azError } from '../lib/labels'

type Row = Purchase & { documents: { id: string; file_name: string }[] }

// Purchases whose document was uploaded for Claude to read, and that still need a person to confirm them.
export default function Pending() {
  const { projects, profiles } = useData()
  const loc = useLocation()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [msg, setMsg] = useState<string>((loc.state as { sent?: string })?.sent ?? '')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('purchases').select('*, documents(id, file_name)').neq('status', 'confirmed').order('created_at', { ascending: false })
    if (error) setErr(azError(error))
    setRows((data as Row[]) ?? [])
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t) }, [load])

  async function remove(r: Row) {
    if (!confirm(`${r.purchase_no} və onun sənədləri silinsin?`)) return
    setErr(''); setMsg('')
    const paths = r.documents.length ? (await supabase.from('documents').select('storage_path').eq('purchase_id', r.id)).data ?? [] : []
    const { error } = await supabase.from('purchases').delete().eq('id', r.id)
    if (error) { setErr(azError(error)); return }
    if (paths.length) await supabase.storage.from('documents').remove(paths.map((p) => p.storage_path))
    setMsg(`${r.purchase_no} silindi.`); load()
  }

  if (!rows) return <p className="muted">Yüklənir…</p>
  return (
    <div>
      <h1>Təsdiq gözləyənlər</h1>
      <p className="muted">Yüklənən sənədləri Claude iş saatlarında (bazar ertəsi–şənbə, 09:00–19:00) hər saat oxuyur. Oxunanları yoxlayıb təsdiqləyin; təsdiqlənənə qədər alış hesablara düşmür.</p>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}
      {rows.length === 0 && <div className="card muted">Gözləyən sənəd yoxdur.</div>}
      {rows.map((r) => {
        const proj = projects.find((p) => p.id === r.draft_project_id)
        const who = profiles.find((p) => p.id === r.recorded_by)
        const d = r.draft
        const ready = r.status === 'review'
        return (
          <div key={r.id} className="card">
            <div className="actions" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <strong>{r.purchase_no}</strong> · {proj ? `${proj.code} · ${proj.name}` : 'Layihə seçilməyib'}
                <div className="muted">{who?.full_name} yükləyib, {fmtDate(r.created_at)} · {r.documents.map((x) => x.file_name).join(', ') || 'sənəd yoxdur'}</div>
                {ready && !r.ai_error && d && (
                  <div style={{ marginTop: 6 }}>
                    <span className="pill ok">Yoxlamağa hazırdır</span>{' '}
                    {d.supplier_name || 'Təchizatçı oxunmadı'}{d.document_no ? ` · №${d.document_no}` : ''}{d.date ? ` · ${fmtDate(d.date)}` : ''}
                    {' · '}{d.lines?.length ?? 0} mal{d.doc_total != null ? ` · ${azn(d.doc_total)} AZN` : ''}
                  </div>
                )}
                {ready && r.ai_error && <div style={{ marginTop: 6 }}><span className="pill over">Oxuna bilmədi</span> {r.ai_error}. Əl ilə doldurun.</div>}
                {!ready && <div style={{ marginTop: 6 }}><span className="pill grey">Claude oxuyur…</span> <span className="muted">Növbəti oxumada hazır olacaq.</span></div>}
              </div>
              <div className="actions">
                <Link className="btn" to={`/purchases/new?draft=${r.id}`}>{ready ? 'Yoxla və təsdiqlə' : 'Gözləmədən özüm doldurum'}</Link>
                <button className="secondary" onClick={() => remove(r)}>Sil</button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
