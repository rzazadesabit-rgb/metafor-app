import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { FileText, RefreshCw, Send, Trash2, Undo2, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { Purchase } from '../lib/types'
import { azn, fmtDate } from '../lib/format'
import { azError } from '../lib/labels'
import { uploadDocuments } from '../lib/upload'

type Doc = { id: string; file_name: string; storage_path: string; url?: string }
type Row = Purchase & { documents: Doc[]; transport_own?: boolean; reject_reason?: string | null; rejected_at?: string | null }

const isImage = (name: string) => /\.(jpe?g|png|webp|heic|gif|bmp)$/i.test(name)

// Uploaded documents waiting for Claude or for a person to confirm them.
export default function Pending() {
  const { projects, profiles, isAdmin } = useData()
  const loc = useLocation()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [msg, setMsg] = useState<string>((loc.state as { sent?: string })?.sent ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('purchases').select('*, documents(id, file_name, storage_path)').neq('status', 'confirmed').order('created_at', { ascending: false })
    if (error) setErr(azError(error))
    const list = (data as Row[]) ?? []
    const paths = list.flatMap((r) => r.documents.map((d) => d.storage_path))
    if (paths.length) {
      const { data: urls } = await supabase.storage.from('documents').createSignedUrls(paths, 3600)
      const byPath = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]))
      for (const r of list) for (const d of r.documents) d.url = byPath.get(d.storage_path) ?? undefined
    }
    setRows(list)
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 120000); return () => clearInterval(t) }, [load])

  const done = (m: string) => { setMsg(m); setErr(''); setBusy(''); load() }
  const fail = (e: unknown) => { setErr(azError(e)); setBusy('') }

  async function remove(r: Row) {
    if (!confirm(`${r.purchase_no} və onun sənədləri silinsin?`)) return
    setBusy(r.id)
    const { error } = await supabase.from('purchases').delete().eq('id', r.id)
    if (error) return fail(error)
    if (r.documents.length) await supabase.storage.from('documents').remove(r.documents.map((d) => d.storage_path))
    done(`${r.purchase_no} silindi.`)
  }

  // Send (again) to Claude: clears what was read, so the next morning run reads it.
  async function resend(r: Row) {
    setBusy(r.id)
    const { error } = await supabase.from('purchases').update({ status: 'reading', draft: null, ai_error: null, ai_read_at: null, reject_reason: null, rejected_at: null, rejected_by: null, read_requested_at: new Date().toISOString() }).eq('id', r.id)
    if (error) return fail(error)
    done(`${r.purchase_no} Claude-a göndərildi. Sabah səhər saat 07:00-da oxunacaq.`)
  }

  // Replace the files (wrong document or a bad photo) and send to Claude again.
  async function replace(r: Row, files: File[]) {
    if (!files.length) return
    const proj = projects.find((p) => p.id === r.draft_project_id)
    if (!proj) { setErr('Bu sənədin layihəsi seçilməyib.'); return }
    setBusy(r.id)
    try {
      const problems = await uploadDocuments(files, proj.code, proj.id, r.id, r.purchase_no)
      if (problems.length === files.length) throw new Error(problems.join(' · '))
      if (r.documents.length) {
        const ids = r.documents.map((d) => d.id)
        await supabase.storage.from('documents').remove(r.documents.map((d) => d.storage_path))
        const { error } = await supabase.from('documents').delete().in('id', ids)
        if (error) throw error
      }
      const { error } = await supabase.from('purchases').update({ status: 'reading', draft: null, ai_error: null, ai_read_at: null, reject_reason: null, rejected_at: null, rejected_by: null, read_requested_at: new Date().toISOString() }).eq('id', r.id)
      if (error) throw error
      done(`${r.purchase_no}: fayl dəyişdirildi və Claude-a göndərildi.${problems.length ? ' Bəzi fayllar yüklənmədi: ' + problems.join(' · ') : ''}`)
    } catch (e) { fail(e) }
  }

  async function reject(r: Row) {
    const reason = prompt(`${r.purchase_no} niyə geri qaytarılır? Bu yazı yükləyən işçiyə göndəriləcək.`, 'Şəkil aydın deyil, yenidən çəkin.')
    if (reason == null) return
    if (!reason.trim()) { setErr('Səbəbi yazın.'); return }
    setBusy(r.id)
    const me = (await supabase.auth.getUser()).data.user?.id
    const { error } = await supabase.from('purchases').update({ status: 'rejected', reject_reason: reason.trim(), rejected_at: new Date().toISOString(), rejected_by: me }).eq('id', r.id)
    if (error) return fail(error)
    done(`${r.purchase_no} geri qaytarıldı. Yükləyən işçiyə bildiriş gedəcək.`)
  }

  if (!rows) return <p className="muted">Yüklənir…</p>
  return (
    <div>
      <h1>Təsdiq gözləyənlər</h1>
      <p className="muted">Gün ərzində yüklənən sənədləri Claude hər səhər saat 07:00-da oxuyur. Oxunanları yoxlayıb təsdiqləyin; təsdiqlənənə qədər alış hesablara düşmür.</p>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}
      {rows.length === 0 && <div className="card muted">Gözləyən sənəd yoxdur.</div>}
      {rows.map((r) => {
        const proj = projects.find((p) => p.id === r.draft_project_id)
        const who = profiles.find((p) => p.id === r.recorded_by)
        const d = r.draft
        const ready = r.status === 'review'
        const rejected = r.status === 'rejected'
        const working = busy === r.id
        return (
          <div key={r.id} className={`card pending-card${rejected ? ' rejected' : ''}`}>
            <div className="pending-docs">
              {r.documents.map((doc) => (
                <a key={doc.id} href={doc.url} target="_blank" rel="noreferrer" title={doc.file_name}>
                  {doc.url && isImage(doc.file_name) ? <img src={doc.url} alt={doc.file_name} loading="lazy" /> : <span className="doc-icon"><FileText size={26} /><small>{doc.file_name}</small></span>}
                </a>
              ))}
              {r.documents.length === 0 && <span className="doc-icon muted"><FileText size={26} /><small>sənəd yoxdur</small></span>}
            </div>
            <div className="pending-body">
              <strong>{r.purchase_no}</strong> · {proj ? `${proj.code} · ${proj.name}` : 'Layihə seçilməyib'}
              <div className="muted">{who?.full_name} yükləyib, {fmtDate(r.created_at)}</div>
              {rejected && <div style={{ marginTop: 6 }}><span className="pill over">Geri qaytarılıb</span> {r.reject_reason}<div className="muted">Faylı dəyişin və ya yenidən Claude-a göndərin.</div></div>}
              {ready && !r.ai_error && d && (
                <div style={{ marginTop: 6 }}>
                  <span className="pill ok">Yoxlamağa hazırdır</span>{' '}
                  {d.supplier_name || 'Təchizatçı oxunmadı'}{d.document_no ? ` · №${d.document_no}` : ''}{d.date ? ` · ${fmtDate(d.date)}` : ''}
                  {' · '}{d.lines?.length ?? 0} mal{d.doc_total != null ? ` · ${azn(d.doc_total)} AZN` : ''}
                </div>
              )}
              {ready && r.ai_error && <div style={{ marginTop: 6 }}><span className="pill over">Oxuna bilmədi</span> {r.ai_error}. Faylı dəyişin və ya əl ilə doldurun.</div>}
              {r.status === 'reading' && <div style={{ marginTop: 6 }}><span className="pill grey">Claude oxuyacaq</span> <span className="muted">Sabah səhər saat 07:00-da oxunacaq.</span></div>}
              <div className="actions pending-actions">
                <Link className="btn" to={`/purchases/new?draft=${r.id}`}>{ready ? 'Yoxla və təsdiqlə' : 'Gözləmədən özüm doldurum'}</Link>
                <label className={`btn secondary${working ? ' disabled' : ''}`}><Upload size={15} /> Faylı dəyiş
                  <input type="file" accept="image/*,application/pdf" multiple style={{ display: 'none' }} disabled={working}
                    onChange={(e) => { replace(r, Array.from(e.target.files ?? [])); e.target.value = '' }} />
                </label>
                {r.status !== 'reading' && <button className="secondary" disabled={working} onClick={() => resend(r)}>{ready ? <RefreshCw size={15} /> : <Send size={15} />} {ready ? 'Claude yenidən oxusun' : 'Claude-a göndər'}</button>}
                {isAdmin && !rejected && <button className="secondary" disabled={working} onClick={() => reject(r)}><Undo2 size={15} /> Geri qaytar</button>}
                <button className="secondary danger" disabled={working} onClick={() => remove(r)}><Trash2 size={15} /> Sil</button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
