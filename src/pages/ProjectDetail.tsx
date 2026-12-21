import Pager from '../components/Pager'
import UnitSelect from '../components/UnitSelect'
import { normUnit } from '../lib/units'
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
import CostSplit from '../components/CostSplit'
import { serverCall } from '../lib/server'
import { FileSpreadsheet, RefreshCw } from 'lucide-react'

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
  const [dash, setDash] = useState<Record<string, number> | null>(null)
  const [report, setReport] = useState<{ busy: boolean; info: string }>({ busy: false, info: '' })
  const [msg, setMsg] = useState('')
  const [page, setPage] = useState(1)
  const [advances, setAdvances] = useState<{ id: string; received_date: string; amount: number; method: string; note: string | null }[]>([])
  const [na, setNa] = useState({ received_date: new Date().toISOString().slice(0, 10), amount: '', method: 'Bank transfer', note: '' })
  const [err, setErr] = useState('')

  const load = useCallback(() => {
    supabase.from('purchase_lines_checked').select('*').eq('project_id', id).then(({ data }) => setLines((data as LineChecked[]) ?? []))
    supabase.from('project_dashboard').select('*').eq('project_id', id).maybeSingle().then(({ data }) => setDash(data ? Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Number(v) || 0])) : null))
    supabase.from('system_status').select('value').eq('key', `report:${id}`).maybeSingle().then(({ data }) => {
      const v = data?.value as { at?: string; path?: string } | undefined
      if (v?.at) setReport((r) => ({ ...r, info: `Son yenilənmə: ${new Date(v.at!).toLocaleString('az-AZ')}` }))
    })
    supabase.from('project_advances').select('id, received_date, amount, method, note').eq('project_id', id).order('received_date', { ascending: false }).then(({ data }) => setAdvances((data ?? []).map((a) => ({ ...a, amount: Number(a.amount) }))))
    supabase.from('documents').select('*').eq('project_id', id).order('created_at', { ascending: false }).then(({ data }) => setDocs(data ?? []))
  }, [id])
  useEffect(() => { load() }, [load])

  if (!project) return <p className="muted">Yüklənir…</p>

  const PAGE = 20
  const pages = Math.max(1, Math.ceil(items.length / PAGE))
  const curPage = Math.min(page, pages)
  const pageItems = items.slice((curPage - 1) * PAGE, curPage * PAGE)
  const advTotal = advances.reduce((a, x) => a + x.amount, 0)

  async function addAdvance(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const amount = Number(na.amount)
    if (!(amount > 0)) { setErr('Avans məbləğini yazın.'); return }
    const { error } = await supabase.from('project_advances').insert({ project_id: id, received_date: na.received_date, amount, method: na.method, note: na.note.trim() || null })
    if (error) { setErr(azError(error)); return }
    setNa({ ...na, amount: '', note: '' }); load()
  }
  async function deleteAdvance(advId: string) {
    if (!confirm('Bu avans qeydi silinsin?')) return
    const { error } = await supabase.from('project_advances').delete().eq('id', advId)
    if (error) setErr(azError(error)); else load()
  }

  const usage = (biId: string) => {
    const ls = lines.filter((l) => l.budget_item_id === biId)
    const qty = ls.reduce((a, l) => a + Number(l.quantity), 0)
    const net = ls.reduce((a, l) => a + Number(l.net_total), 0)
    return { qty, net, avg: qty ? net / qty : null, maxPrice: ls.length ? Math.max(...ls.map((l) => Number(l.net_unit_price))) : null }
  }
  const notInBudget = lines.filter((l) => !l.budget_item_id)
  const topOver = items.map((b) => { const u = usage(b.id); return { b, u, extra: u.net - u.qty * Number(b.unit_price) } })
    .filter((x) => x.extra > 0.005).sort((a, c) => c.extra - a.extra).slice(0, 5)

  async function refreshReport() {
    setReport({ busy: true, info: '' })
    try {
      const r = await serverCall('/report', { project_id: id }) as { path: string }
      setReport({ busy: false, info: `Yeniləndi: Dropbox → ${r.path}` })
    } catch (x) { setReport({ busy: false, info: azError(x) }) }
  }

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

  async function clearBudget() {
    if (!project || !items.length) return
    if (!confirm(`${project.code} layihəsinin bütün büdcəsi (${items.length} maddə) silinsin?\n\nAlışlar silinmir, amma onlara bağlı sətirlər "Büdcədə yoxdur" kimi görünəcək. Bunu geri qaytarmaq olmaz.`)) return
    const { error } = await supabase.from('budget_items').delete().eq('project_id', project.id)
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
          unit: normUnit(String(pick(r, 'Vahid', 'Unit') ?? 'ədəd')),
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

      {dash && (
        <section className="dash">
          <div className="dash-tiles">
            <div><div className="k">Büdcə</div><div className="v">{azn(dash.budget_net)}</div></div>
            <div><div className="k">Xərclənib</div><div className="v">{azn(dash.cost_net)}</div>
              <div className="muted">{dash.budget_net > 0 ? `büdcənin ${Math.round((dash.cost_net / dash.budget_net) * 100)}%-i` : 'büdcə yoxdur'}</div></div>
            <div className={dash.budget_net - dash.cost_net < 0 ? 'bad' : ''}><div className="k">Qalıq</div><div className="v">{azn(dash.budget_net - dash.cost_net)}</div></div>
            <div className={dash.overrun_net > 0 ? 'bad' : ''}><div className="k">Büdcə aşımı (baha alınıb)</div><div className="v">{azn(dash.overrun_net)}</div></div>
          </div>
          <p className="muted dash-note">Bütün məbləğlər AZN-dir. Büdcə, xərc və aşım ƏDV-siz, ödənişlər ƏDV daxil.</p>
          <div className="dash-tiles pay">
            <div><div className="k">Nağd ödənilib</div><div className="v">{azn(dash.paid_cash)}</div></div>
            <div><div className="k">Bank köçürməsi</div><div className="v">{azn(dash.paid_bank)}</div></div>
            <div><div className="k">İşçilərin öz pulu</div><div className="v">{azn(dash.paid_employee)}</div></div>
            <div className={dash.unpaid > 0.005 ? 'warn-t' : ''}><div className="k">Borc (ödənilməyib)</div><div className="v">{azn(Math.max(0, dash.unpaid))}</div></div>
          </div>
          <div className="card advances" style={{ marginTop: 12 }}>
            <div className="actions" style={{ justifyContent: 'space-between', margin: 0 }}>
              <h3 style={{ margin: 0 }}>Müştəridən alınan avans</h3>
              <div><strong>{azn(advTotal)} AZN</strong>{dash.budget_net > 0 && advTotal > 0 && <span className="muted"> · büdcənin {Math.round((advTotal / dash.budget_net) * 100)}%-i</span>}{advTotal > 0 && <span className="muted"> · xərcdən {advTotal >= dash.cost_net ? 'artıq' : 'az'}: {azn(Math.abs(advTotal - dash.cost_net))}</span>}</div>
            </div>
            {advances.length > 0 && <div className="table-wrap"><table>
              <thead><tr><th>Tarix</th><th>Üsul</th><th>Qeyd</th><th className="num">Məbləğ</th>{isAdmin && <th></th>}</tr></thead>
              <tbody>{advances.map((a) => <tr key={a.id}><td>{fmtDate(a.received_date)}</td><td>{az(a.method)}</td><td>{a.note}</td><td className="num">{azn(a.amount)}</td>{isAdmin && <td><button className="small secondary" onClick={() => deleteAdvance(a.id)}>Sil</button></td>}</tr>)}</tbody>
            </table></div>}
            {advances.length === 0 && <p className="muted">Hələ avans qeyd olunmayıb.</p>}
            {isAdmin && <form className="row" onSubmit={addAdvance} style={{ alignItems: 'flex-end' }}>
              <div style={{ flexBasis: 150 }}><label>Tarix</label><input type="date" value={na.received_date} onChange={(e) => setNa({ ...na, received_date: e.target.value })} required /></div>
              <div style={{ flexBasis: 130 }}><label>Məbləğ, AZN</label><input type="number" step="any" min="0" inputMode="decimal" value={na.amount} onChange={(e) => setNa({ ...na, amount: e.target.value })} required /></div>
              <div style={{ flexBasis: 160 }}><label>Üsul</label><select value={na.method} onChange={(e) => setNa({ ...na, method: e.target.value })}><option value="Bank transfer">Bank köçürməsi</option><option value="Cash">Nağd</option></select></div>
              <div style={{ flexGrow: 2 }}><label>Qeyd</label><input value={na.note} onChange={(e) => setNa({ ...na, note: e.target.value })} placeholder="məs. 1-ci avans, 30%" /></div>
              <div style={{ flexGrow: 0 }}><button>Avans əlavə et</button></div>
            </form>}
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <h3 style={{ margin: 0 }}>Xərc növləri</h3>
            <CostSplit costs={{ Materials: dash.materials_net, Labour: dash.labour_net, Transport: dash.transport_net, Other: dash.other_net }} />
          </div>
          {topOver.length > 0 && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Ən çox aşan 5 büdcə sətri</h3>
              <div className="table-wrap"><table>
                <thead><tr><th>Kod</th><th>Ad</th><th className="num">Alınan miqdar</th><th className="num">Büdcə ilə olmalı idi</th><th className="num">Faktiki</th><th className="num">Fərq</th></tr></thead>
                <tbody>{topOver.map(({ b, u, extra }) => (
                  <tr key={b.id} className="over"><td>{b.item_code}</td><td>{b.description}</td><td className="num">{u.qty} {az(b.unit)}</td>
                    <td className="num">{azn(u.qty * Number(b.unit_price))}</td><td className="num">{azn(u.net)}</td><td className="num"><b>+{azn(extra)}</b></td></tr>
                ))}</tbody>
              </table></div>
            </div>
          )}
          <div className="actions report-row">
            <span className="muted"><FileSpreadsheet size={16} /> Excel hesabatı Dropbox-da layihə qovluğundadır və hər gecə yenilənir. {report.info}</span>
            <button className="secondary" disabled={report.busy} onClick={refreshReport}><RefreshCw size={15} /> {report.busy ? 'Yenilənir…' : 'İndi yenilə'}</button>
          </div>
        </section>
      )}

      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h2>Büdcə / təklif (qiymətlər ƏDV-siz)</h2>
        {isAdmin && <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
          {items.length > 0 && <button type="button" className="secondary danger" onClick={clearBudget}>Büdcəni sil ({items.length})</button>}
          <label className="btn secondary" style={{ margin: 0, color: 'var(--blue)' }} title="Sadə şablon: Mal kodu, Malın adı, Vahid, Büdcə miqdarı, Büdcə vahid qiyməti">Şablon Excel idxalı<input type="file" accept=".xlsx" style={{ display: 'none' }} onChange={(e) => importBudget(e.target.files?.[0])} /></label>
        </span>}
      </div>
      {isAdmin && <BoqImport projectId={project.id} projectCode={project.code} existingCodes={new Set(items.map((b) => b.item_code))} onDone={reload} />}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Kod</th><th>Ad</th><th>Vahid</th><th className="num">Büdcə miqdarı</th><th className="num">Büdcə qiyməti</th><th className="num">Büdcə cəmi</th><th className="num">Alınan miqdar</th><th className="num">Orta ödənilən qiymət</th><th className="num">Xərclənib (ƏDV-siz)</th><th className="num">Qalıq</th><th></th></tr></thead>
          <tbody>
            {pageItems.map((b) => {
              const u = usage(b.id)
              const overQty = u.qty > Number(b.quantity) && Number(b.quantity) > 0
              const overPrice = u.maxPrice != null && Math.round(u.maxPrice * 1e4) > Math.round(Number(b.unit_price) * 1e4)
              return (
                <tr key={b.id} className={overQty || overPrice ? 'over' : ''}>
                  <td>{b.item_code}</td>
                  <td className="desc-cell" title={[b.section, b.brand].filter(Boolean).join(' · ')}>{isAdmin ? <input defaultValue={b.description} onBlur={(e) => e.target.value !== b.description && updateItem(b.id, 'description', e.target.value)} /> : b.description}</td>
                  <td>{az(b.unit)}</td>
                  <td className="num">{isAdmin ? <input style={{ width: 90 }} type="number" step="any" defaultValue={b.quantity} onBlur={(e) => Number(e.target.value) !== Number(b.quantity) && updateItem(b.id, 'quantity', e.target.value)} /> : Number(b.quantity)}</td>
                  <td className="num">{isAdmin ? <input style={{ width: 90 }} type="number" step="any" defaultValue={b.unit_price} onBlur={(e) => Number(e.target.value) !== Number(b.unit_price) && updateItem(b.id, 'unit_price', e.target.value)} /> : azn(b.unit_price)}</td>
                  <td className="num">{azn(Number(b.quantity) * Number(b.unit_price))}</td>
                  <td className="num">{u.qty || ''}{overQty && <span className="pill over" style={{ marginLeft: 4 }}>miqdar artıqdır</span>}</td>
                  <td className="num">{azn(u.avg)}{u.avg != null && Number(b.unit_price) > 0 && <span className="muted"> ({pct(u.avg / Number(b.unit_price) - 1)})</span>}</td>
                  <td className="num">{u.net ? azn(u.net) : ''}</td>
                  <td className={`num${Number(b.quantity) * Number(b.unit_price) - u.net < 0 ? ' neg' : ''}`}>{u.net ? azn(Number(b.quantity) * Number(b.unit_price) - u.net) : ''}</td>
                  <td>{isAdmin && <button className="small secondary" onClick={() => deleteItem(b.id)}>Sil</button>}</td>
                </tr>
              )
            })}
            {items.length === 0 && <tr><td colSpan={11} className="muted">Hələ büdcə maddəsi yoxdur.{isAdmin ? ' Aşağıda əlavə edin və ya Excel faylı idxal edin.' : ''}</td></tr>}
          </tbody>
          <tfoot><tr><td colSpan={5}>Cəmi</td><td className="num">{azn(items.reduce((a, b) => a + Number(b.quantity) * Number(b.unit_price), 0))}</td><td></td><td></td><td className="num">{azn(lines.filter((l) => l.budget_item_id).reduce((a, l) => a + Number(l.net_total), 0))}</td><td></td><td></td></tr></tfoot>
        </table>
        <Pager page={curPage} pages={pages} onPage={setPage} />
        {pages > 1 && <p className="muted" style={{ textAlign: 'center', margin: '0 0 10px' }}>{(curPage - 1) * PAGE + 1}–{Math.min(curPage * PAGE, items.length)} / {items.length} maddə</p>}
      </div>
      {isAdmin && (
        <form className="card row" onSubmit={addItem} style={{ alignItems: 'flex-end' }}>
          <div><label>Mal kodu</label><input value={nb.item_code} onChange={(e) => setNb({ ...nb, item_code: e.target.value })} required /></div>
          <div style={{ flexGrow: 3 }}><label>Ad</label><input value={nb.description} onChange={(e) => setNb({ ...nb, description: e.target.value })} required /></div>
          <div style={{ flexBasis: 80 }}><label>Vahid</label><UnitSelect value={nb.unit} onChange={(v) => setNb({ ...nb, unit: v })} /></div>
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
