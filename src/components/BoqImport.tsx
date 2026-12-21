import { normUnit } from '../lib/units'
import { useCallback, useEffect, useState } from 'react'
import { FileSpreadsheet, Upload, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { readWorkbook } from '../lib/excel'
import { budgetPrice, parseBoq, type BoqRow, type PriceMode } from '../lib/boq'
import { safeName, openDocument } from '../lib/upload'
import { azError } from '../lib/labels'
import { azn, fmtDate } from '../lib/format'
import type { BoqImport as BoqRec } from '../lib/types'

const STATUS: Record<BoqRec['status'], string> = { reading: 'Claude oxuyur', review: 'Yoxlamağa hazırdır', done: 'İdxal edilib' }

export default function BoqImport({ projectId, projectCode, existingCodes, onDone }: { projectId: string; projectCode: string; existingCodes: Set<string>; onDone: () => void }) {
  const [rows, setRows] = useState<BoqRow[] | null>(null)
  const [source, setSource] = useState<{ name: string; boqId?: string } | null>(null)
  const [mode, setMode] = useState<PriceMode>('material')
  const [list, setList] = useState<BoqRec[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')

  const load = useCallback(() => {
    supabase.from('boq_imports').select('*').eq('project_id', projectId).order('created_at', { ascending: false }).then(({ data }) => setList((data as BoqRec[]) ?? []))
  }, [projectId])
  useEffect(() => { load() }, [load])

  async function pick(file: File | undefined) {
    if (!file) return
    setErr(''); setMsg(''); setBusy(true)
    try {
      if (/\.xlsx$/i.test(file.name)) {
        const parsed = parseBoq(await readWorkbook(file, true))
        if (!parsed) { setErr('Bu Excel faylında BOQ cədvəli tapılmadı. Başlıq sətrində "Description", "Unit" və "Quantity" (və ya Ad, Vahid, Miqdar) sütunları olmalıdır.'); return }
        setRows(parsed.rows); setSource({ name: `${file.name} · ${parsed.sheet}` })
      } else {
        const path = `${projectCode}/BOQ/${Date.now()}-${safeName(file.name)}`
        const up = await supabase.storage.from('documents').upload(path, file, { contentType: file.type || undefined })
        if (up.error) throw up.error
        const ins = await supabase.from('boq_imports').insert({ project_id: projectId, storage_path: path, file_name: file.name, status: 'reading' })
        if (ins.error) throw ins.error
        setMsg('Fayl yükləndi. Claude onu sabah səhər saat 07:00-da oxuyacaq. Hazır olanda burada "Yoxlamağa hazırdır" görünəcək.')
        load()
      }
    } catch (x) { setErr(azError(x)) } finally { setBusy(false) }
  }

  function openDraft(b: BoqRec) {
    const items = b.draft?.items ?? []
    setRows(items.map((it) => ({
      include: it.quantity > 0, item_code: it.code, description: it.description, unit: it.unit, quantity: it.quantity,
      material_price: it.material_price, labour_price: it.labour_price,
      unit_total: it.unit_price ?? (it.material_price != null || it.labour_price != null ? (it.material_price ?? 0) + (it.labour_price ?? 0) : null),
      brand: it.brand, section: it.section,
    })))
    setSource({ name: b.file_name, boqId: b.id })
  }

  async function confirm() {
    if (!rows) return
    const chosen = rows.filter((r) => r.include)
    if (!chosen.length) { setErr('Heç bir sətir seçilməyib.'); return }
    setBusy(true); setErr('')
    try {
      const payload = chosen.map((r) => ({
        project_id: projectId, item_code: r.item_code, description: r.description, unit: normUnit(r.unit), quantity: r.quantity,
        unit_price: Math.round(budgetPrice(r, mode) * 1e4) / 1e4,
        material_price: r.material_price, labour_price: r.labour_price, brand: r.brand, section: r.section,
      }))
      for (let i = 0; i < payload.length; i += 500) {
        const { error } = await supabase.from('budget_items').upsert(payload.slice(i, i + 500), { onConflict: 'project_id,item_code' })
        if (error) throw error
      }
      if (source?.boqId) await supabase.from('boq_imports').update({ status: 'done' }).eq('id', source.boqId)
      const updated = chosen.filter((r) => existingCodes.has(r.item_code)).length
      setMsg(`${chosen.length} büdcə maddəsi idxal edildi${updated ? ` (${updated} mövcud maddə yeniləndi)` : ''}.`)
      setRows(null); setSource(null); load(); onDone()
    } catch (x) { setErr(azError(x)) } finally { setBusy(false) }
  }

  const set = (i: number, patch: Partial<BoqRow>) => setRows((rs) => rs!.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const chosen = rows?.filter((r) => r.include) ?? []
  const total = chosen.reduce((a, r) => a + r.quantity * budgetPrice(r, mode), 0)
  // totals of the selected rows (quantity × unit price)
  const sumMat = chosen.reduce((a, r) => a + r.quantity * (r.material_price ?? 0), 0)
  const sumLab = chosen.reduce((a, r) => a + r.quantity * (r.labour_price ?? 0), 0)
  const sumAll = chosen.reduce((a, r) => a + r.quantity * (r.unit_total ?? (r.material_price ?? 0) + (r.labour_price ?? 0)), 0)
  const hasSplit = rows?.some((r) => r.material_price != null && r.labour_price != null && (r.labour_price ?? 0) > 0)
  const open = list.filter((b) => b.status !== 'done')

  return (
    <div className="card boq">
      <div className="actions" style={{ justifyContent: 'space-between', margin: 0 }}>
        <div>
          <h3 style={{ margin: 0 }}><FileSpreadsheet size={18} /> BOQ idxalı</h3>
          <p className="muted" style={{ margin: '4px 0 0' }}>Tenderin BOQ faylını yükləyin. Excel dərhal oxunur, PDF və şəkilləri Claude oxuyur.</p>
        </div>
        {!rows && <label className="btn" style={{ margin: 0 }}><Upload size={16} /> {busy ? 'Oxunur…' : 'BOQ yüklə'}<input type="file" accept=".xlsx,.pdf,image/*" style={{ display: 'none' }} disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} /></label>}
      </div>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}

      {!rows && open.length > 0 && (
        <ul className="boq-list">
          {open.map((b) => (
            <li key={b.id}>
              <a href="#" onClick={(e) => { e.preventDefault(); openDocument(b.storage_path) }}>{b.file_name}</a>
              <span className="muted"> · {fmtDate(b.created_at)}</span>
              <span className={`pill ${b.status === 'review' ? 'ok' : ''}`}>{STATUS[b.status]}</span>
              {b.ai_error && <span className="muted"> {b.ai_error}</span>}
              {b.status === 'review' && <button className="small" onClick={() => openDraft(b)}>Yoxla və idxal et</button>}
            </li>
          ))}
        </ul>
      )}

      {rows && (
        <>
          <div className="actions" style={{ justifyContent: 'space-between' }}>
            <p style={{ margin: 0 }}><b>{source?.name}</b> · {rows.length} sətir tapıldı, {chosen.length} seçilib · Büdcə cəmi <b>{azn(total)}</b> (ƏDV-siz)</p>
            <button className="secondary small" onClick={() => { setRows(null); setSource(null) }}><X size={14} /> Ləğv et</button>
          </div>
          <div className="boq-sums">
            {hasSplit && <div><span>Material cəmi</span><b>{azn(sumMat)}</b></div>}
            {hasSplit && <div><span>İşçilik cəmi</span><b>{azn(sumLab)}</b></div>}
            <div><span>Yekun (BOQ üzrə)</span><b>{azn(sumAll)}</b></div>
            <div><span>Büdcəyə yazılacaq</span><b>{azn(total)}</b></div>
          </div>
          {hasSplit && (
            <div className="seg">
              <span>Büdcə qiyməti kimi:</span>
              <label><input type="radio" checked={mode === 'material'} onChange={() => setMode('material')} /> Yalnız material qiyməti</label>
              <label><input type="radio" checked={mode === 'total'} onChange={() => setMode('total')} /> Material + işçilik</label>
            </div>
          )}
          <div className="table-wrap" style={{ maxHeight: 460 }}>
            <table>
              <thead><tr><th><input type="checkbox" checked={chosen.length === rows.length} onChange={(e) => setRows(rows.map((r) => ({ ...r, include: e.target.checked })))} /></th><th>Kod</th><th>Ad</th><th>Vahid</th><th className="num">Miqdar</th><th className="num">Material</th><th className="num">İşçilik</th><th className="num">Büdcə qiyməti</th><th>Marka</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={r.include ? '' : 'off'}>
                    <td><input type="checkbox" checked={r.include} onChange={(e) => set(i, { include: e.target.checked })} /></td>
                    <td>{r.item_code}{existingCodes.has(r.item_code) && <span className="pill" title="Bu kodla maddə artıq var, yenilənəcək">var</span>}</td>
                    <td><input value={r.description} onChange={(e) => set(i, { description: e.target.value })} title={r.section ?? ''} /></td>
                    <td>{normUnit(r.unit)}</td>
                    <td className="num"><input type="number" step="any" style={{ width: 80 }} value={r.quantity} onChange={(e) => set(i, { quantity: Number(e.target.value) || 0 })} /></td>
                    <td className="num">{r.material_price != null ? azn(r.material_price) : '–'}</td>
                    <td className="num">{r.labour_price != null ? azn(r.labour_price) : '–'}</td>
                    <td className="num"><b>{azn(budgetPrice(r, mode))}</b></td>
                    <td className="muted">{r.brand}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="boq-total"><td></td><td colSpan={4}>Cəmi ({chosen.length} seçilmiş sətir, ƏDV-siz)</td>
                <td className="num">{hasSplit ? azn(sumMat) : '–'}</td><td className="num">{hasSplit ? azn(sumLab) : '–'}</td><td className="num">{azn(total)}</td><td className="muted">Yekun {azn(sumAll)}</td></tr></tfoot>
            </table>
          </div>
          <div className="actions"><button onClick={confirm} disabled={busy}>{busy ? 'Saxlanılır…' : `${chosen.length} maddəni büdcəyə əlavə et`}</button></div>
        </>
      )}
    </div>
  )
}
