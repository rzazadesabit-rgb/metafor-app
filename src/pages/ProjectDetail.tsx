import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { PROJECT_STATUSES, type DocumentRow, type LineChecked } from '../lib/types'
import { azn, fmtDate, pct } from '../lib/format'
import { readWorkbook } from '../lib/excel'
import { openDocument } from '../lib/upload'
import { az, azError } from '../lib/labels'
import BoqImport from '../components/BoqImport'

const pick = (row: Record<string, unknown>, ...names: string[]) => {
  for (const n of names) {
    const k = Object.keys(row).find((h) => h.toLowerCase().startsWith(n.toLowerCase()))
    if (k && row[k] != null && row[k] !== '') return row[k]
  }
  return null
}

export default function ProjectDetail() {
  const { id } = useParams()
  const { projects, budget, isAdmin, reload } = useData()
  const project = projects.find((p) => p.id === id)
  const items = useMemo(() => budget.filter((b) => b.project_id === id), [budget, id])
  const [lines, setLines] = useState<LineChecked[]>([])
  const [docs, setDocs] = useState<DocumentRow[]>([])
  const [edit, setEdit] = useState(false)
  const [pv, setPv] = useState({ code: '', name: '', client: '', status: 'Active' })
  const [nb, setNb] = useState({ item_code: '', description: '', unit: 'ədəd', quantity: '', unit_price: '' })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(() => {
    supabase.from('purchase_lines_checked').select('*').eq('project_id', id).then(({ data }) => setLines((data as LineChecked[]) ?? []))
    supabase.from('documents').select('*').eq('project_id', id).order('created_at', { ascending: false }).then(({ data }) => setDocs(data ?? []))
  }, [id])
  useEffect(() => { load() }, [load])

  if (!project) return <p className="muted">Yüklənir…</p>

  const usage = (biId: string) => {
    const ls = lines.filter((l) => l.budget_item_id === biId)
    const qty = ls.reduce((a, l) => a + Number(l.quantity), 0)
    const net = ls.reduce((a, l) => a + Number(l.net_total), 0)
    return { qty, net, avg: qty ? net / qty : null, maxPrice: ls.length ? Math.max(...ls.map((l) => Number(l.net_unit_price))) : null }
  }
  const notInBudget = lines.filter((l) => !l.budget_item_id)

  async function saveProject() {
    const { error } = await supabase.from('projects').update({ code: pv.code, name: pv.name, client: pv.client || null, status: pv.status }).eq('id', project!.id)
    if (error) setErr(azError(error)); else { setEdit(false); reload() }
  }

  async function addItem(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const { error } = await supabase.from('budget_items').insert({ project_id: id, item_code: nb.item_code.trim(), description: nb.description.trim(), unit: nb.unit.trim() || 'ədəd', quantity: Number(nb.quantity) || 0, unit_price: Number(nb.unit_price) || 0 })
    if (error) { setErr(azError(error)); return }
    setNb({ item_code: '', description: '', unit: 'ədəd', quantity: '', unit_price: '' }); reload()
  }

  async function updateItem(biId: string, field: string, value: string) {
    const v = field === 'quantity' || field === 'unit_price' ? Number(value) || 0 : value
    const { error } = await supabase.from('budget_items').update({ [field]: v }).eq('id', biId)
    if (error) setErr(azError(error)); else reload()
  }

  async function deleteItem(biId: string) {
    if (!confirm('Bu büdcə maddəsi silinsin? Ona bağlı alışlar "Büdcədə yoxdur" kimi görünəcək.')) return
    const { error } = await supabase.from('budget_items').delete().eq('id', biId)
    if (error) setErr(azError(error)); else reload()
  }

  async function importBudget(file: File | undefined) {
    if (!file) return
    setErr(''); setMsg('')
    try {
      const wb = await readWorkbook(file)
      const sheet = wb['Büdcə'] ?? wb['Budget'] ?? Object.values(wb)[0] ?? []
      const rows = sheet
        .filter((r) => { const pc = pick(r, 'Layihə kodu', 'Project Code'); return !pc || String(pc).trim() === project!.code })
        .map((r) => ({
          project_id: id,
          item_code: String(pick(r, 'Mal kodu', 'Kod', 'Item Code', 'Code') ?? '').trim(),
          description: String(pick(r, 'Malın adı', 'Ad', 'Item Description', 'Description', 'Item') ?? '').trim(),
          unit: String(pick(r, 'Vahid', 'Unit') ?? 'ədəd').trim(),
          quantity: Number(pick(r, 'Büdcə miqdarı', 'Miqdar', 'Budget Qty', 'Qty', 'Quantity')) || 0,
          unit_price: Number(pick(r, 'Büdcə vahid qiyməti', 'Vahid qiymət', 'Qiymət', 'Budget Unit Price', 'Unit Price', 'Price')) || 0,
        }))
        .filter((r) => r.item_code && r.description)
      if (!rows.length) { setErr('Büdcə sətri tapılmadı. Lazım olan sütunlar: Mal kodu, Malın adı, Vahid, Büdcə miqdarı, Büdcə vahid qiyməti (ƏDV-siz).'); return }
      const { error } = await supabase.from('budget_items').upsert(rows, { onConflict: 'project_id,item_code' })
      if (error) throw error
      setMsg(`${rows.length} büdcə maddəsi idxal edildi.`); reload()
    } catch (x) { setErr(azError(x)) }
  }

  return (
    <div>
      {edit ? (
        <div className="card">
          <div className="row">
            <div className="field"><label>Kod</label><input value={pv.code} onChange={(e) => setPv({ ...pv, code: e.target.value })} /></div>
            <div className="field" style={{ flexGrow: 2 }}><label>Ad</label><input value={pv.name} onChange={(e) => setPv({ ...pv, name: e.target.value })} /></div>
            <div className="field"><label>Sifarişçi</label><input value={pv.client} onChange={(e) => setPv({ ...pv, client: e.target.value })} /></div>
            <div className="field"><label>Status</label><select value={pv.status} onChange={(e) => setPv({ ...pv, status: e.target.value })}>{PROJECT_STATUSES.map((s) => <option key={s} value={s}>{az(s)}</option>)}</select></div>
          </div>
          <div className="actions"><button onClick={saveProject}>Yadda saxla</button><button className="secondary" onClick={() => setEdit(false)}>Ləğv et</button></div>
        </div>
      ) : (
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <div><h1>{project.code} · {project.name}</h1><p className="muted">{project.client} · {az(project.status)}</p></div>
          {isAdmin && <button className="secondary" onClick={() => { setPv({ code: project.code, name: project.name, client: project.client ?? '', status: project.status }); setEdit(true) }}>Layihəni dəyiş</button>}
        </div>
      )}
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}

      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h2>Büdcə / təklif (qiymətlər ƏDV-siz)</h2>
        {isAdmin && <label className="btn secondary" style={{ margin: 0, color: 'var(--blue)' }} title="Sadə şablon: Mal kodu, Malın adı, Vahid, Büdcə miqdarı, Büdcə vahid qiyməti">Şablon Excel idxalı<input type="file" accept=".xlsx" style={{ display: 'none' }} onChange={(e) => importBudget(e.target.files?.[0])} /></label>}
      </div>
      {isAdmin && <BoqImport projectId={project.id} projectCode={project.code} existingCodes={new Set(items.map((b) => b.item_code))} onDone={reload} />}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Kod</th><th>Ad</th><th>Vahid</th><th className="num">Büdcə miqdarı</th><th className="num">Büdcə qiyməti</th><th className="num">Büdcə cəmi</th><th className="num">Alınan miqdar</th><th className="num">Orta ödənilən qiymət</th><th className="num">Xərclənib (ƏDV-siz)</th><th></th></tr></thead>
          <tbody>
            {items.map((b) => {
              const u = usage(b.id)
              const overQty = u.qty > Number(b.quantity) && Number(b.quantity) > 0
              const overPrice = u.maxPrice != null && Math.round(u.maxPrice * 1e4) > Math.round(Number(b.unit_price) * 1e4)
              return (
                <tr key={b.id} className={overQty || overPrice ? 'over' : ''}>
                  <td>{b.item_code}</td>
                  <td title={[b.section, b.brand].filter(Boolean).join(' · ')}>{isAdmin ? <input defaultValue={b.description} onBlur={(e) => e.target.value !== b.description && updateItem(b.id, 'description', e.target.value)} /> : b.description}</td>
                  <td>{az(b.unit)}</td>
                  <td className="num">{isAdmin ? <input style={{ width: 90 }} type="number" step="any" defaultValue={b.quantity} onBlur={(e) => Number(e.target.value) !== Number(b.quantity) && updateItem(b.id, 'quantity', e.target.value)} /> : Number(b.quantity)}</td>
                  <td className="num">{isAdmin ? <input style={{ width: 90 }} type="number" step="any" defaultValue={b.unit_price} onBlur={(e) => Number(e.target.value) !== Number(b.unit_price) && updateItem(b.id, 'unit_price', e.target.value)} /> : azn(b.unit_price)}</td>
                  <td className="num">{azn(Number(b.quantity) * Number(b.unit_price))}</td>
                  <td className="num">{u.qty || ''}{overQty && <span className="pill over" style={{ marginLeft: 4 }}>miqdar artıqdır</span>}</td>
                  <td className="num">{azn(u.avg)}{u.avg != null && Number(b.unit_price) > 0 && <span className="muted"> ({pct(u.avg / Number(b.unit_price) - 1)})</span>}</td>
                  <td className="num">{u.net ? azn(u.net) : ''}</td>
                  <td>{isAdmin && <button className="small secondary" onClick={() => deleteItem(b.id)}>Sil</button>}</td>
                </tr>
              )
            })}
            {items.length === 0 && <tr><td colSpan={10} className="muted">Hələ büdcə maddəsi yoxdur.{isAdmin ? ' Aşağıda əlavə edin və ya Excel faylı idxal edin.' : ''}</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={5}>Cəmi</td><td className="num">{azn(items.reduce((a, b) => a + Number(b.quantity) * Number(b.unit_price), 0))}</td><td></td><td></td><td className="num">{azn(lines.filter((l) => l.budget_item_id).reduce((a, l) => a + Number(l.net_total), 0))}</td><td></td></tr></tfoot>
        </table>
      </div>
      {isAdmin && (
        <form className="card row" onSubmit={addItem} style={{ alignItems: 'flex-end' }}>
          <div><label>Mal kodu</label><input value={nb.item_code} onChange={(e) => setNb({ ...nb, item_code: e.target.value })} required /></div>
          <div style={{ flexGrow: 3 }}><label>Ad</label><input value={nb.description} onChange={(e) => setNb({ ...nb, description: e.target.value })} required /></div>
          <div style={{ flexBasis: 80 }}><label>Vahid</label><input value={nb.unit} onChange={(e) => setNb({ ...nb, unit: e.target.value })} /></div>
          <div style={{ flexBasis: 100 }}><label>Miqdar</label><input type="number" step="any" value={nb.quantity} onChange={(e) => setNb({ ...nb, quantity: e.target.value })} /></div>
          <div style={{ flexBasis: 120 }}><label>Vahid qiymət</label><input type="number" step="any" value={nb.unit_price} onChange={(e) => setNb({ ...nb, unit_price: e.target.value })} /></div>
          <div style={{ flexGrow: 0 }}><button>Əlavə et</button></div>
        </form>
      )}

      {notInBudget.length > 0 && <>
        <h2>Büdcədə olmayan alınmış mallar</h2>
        <div className="table-wrap card" style={{ padding: 0 }}><table>
          <thead><tr><th>Tarix</th><th>Alış</th><th>Mal</th><th className="num">Miqdar</th><th className="num">Xalis vahid</th><th className="num">Xalis cəm</th></tr></thead>
          <tbody>{notInBudget.map((l) => <tr key={l.id} className="notin"><td>{fmtDate(l.purchase_date)}</td><td><a href={`/purchases/${l.purchase_id}`}>{l.purchase_no}</a></td><td>{l.description}</td><td className="num">{Number(l.quantity)} {az(l.unit)}</td><td className="num">{azn(l.net_unit_price)}</td><td className="num">{azn(l.net_total)}</td></tr>)}</tbody>
        </table></div>
      </>}

      <h2>Layihə qovluğu ({docs.length} sənəd)</h2>
      <div className="card thumbs">
        {docs.map((d) => <a key={d.id} href="#" onClick={(e) => { e.preventDefault(); openDocument(d.storage_path) }}>📄 {d.storage_path.split('/')[1]} · {d.file_name}</a>)}
        {docs.length === 0 && <span className="muted">Hələ sənəd yoxdur.</span>}
      </div>
    </div>
  )
}
