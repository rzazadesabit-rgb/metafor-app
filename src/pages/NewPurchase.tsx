import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'
import { today, azn } from '../lib/format'
import { round2 } from '../lib/vat'
import { VAT_MODES, type VatMode } from '../lib/types'
import SupplierPicker from '../components/SupplierPicker'
import LineEditor, { draftToRow, emptyLine, lineCalc, type LineDraft } from '../components/LineEditor'
import { uploadDocuments } from '../lib/upload'
import { readDocument } from '../lib/ocr'
import { matchBudget, matchSupplier, parseDocument, type ParsedDoc } from '../lib/docparse'

type Step = 'upload' | 'reading' | 'confirm'
type HeadField = 'date' | 'docNo' | 'supplier' | 'vat'

type PaidHow = 'unpaid' | 'Cash' | 'Bank transfer' | 'Employee own money' | 'Deposit'

export default function NewPurchase() {
  const { projects, budget, me, profiles, suppliers } = useData()
  const nav = useNavigate()
  const [step, setStep] = useState<Step>('upload')
  const [projectId, setProjectId] = useState('')
  const [progress, setProgress] = useState<{ msg: string; pct: number }>({ msg: '', pct: 0 })
  const [parsed, setParsed] = useState<(ParsedDoc & { method: string }) | null>(null)
  const [check, setCheck] = useState<Partial<Record<HeadField, true>>>({})
  const [previewUrl, setPreviewUrl] = useState('')
  const unflag = (k: HeadField) => setCheck((c) => { const n = { ...c }; delete n[k]; return n })
  const [date, setDate] = useState(today())
  const [supplierId, setSupplierId] = useState('')
  const [docNo, setDocNo] = useState('')
  const [note, setNote] = useState('')
  const [defaultVat, setDefaultVat] = useState<VatMode>('Excluded')
  const [lines, setLines] = useState<LineDraft[]>([emptyLine('', 'Excluded')])
  const [files, setFiles] = useState<File[]>([])
  const [paidHow, setPaidHow] = useState<PaidHow>('unpaid')
  const [payAmount, setPayAmount] = useState('')
  const [payer, setPayer] = useState(me?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const totals = useMemo(() => {
    let net = 0, vat = 0, gross = 0, over = 0
    for (const l of lines) {
      const bi = budget.find((b) => b.id === l.budget_item_id)
      const c = lineCalc(l, bi?.unit_price)
      net += c.netTotal; vat += c.vat; gross += c.gross
      if (c.status === 'Over budget' && Number(l.quantity) && Number(l.doc_unit_price)) over++
    }
    return { net: round2(net), vat: round2(vat), gross: round2(gross), over }
  }, [lines, budget])

  useEffect(() => {
    if (!files[0]) { setPreviewUrl(''); return }
    const u = URL.createObjectURL(files[0]); setPreviewUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [files])

  async function startReading(picked: File[]) {
    if (!picked.length) return
    setFiles(picked)
    setError('')
    setStep('reading')
    setProgress({ msg: 'Starting…', pct: 1 })
    try {
      let text = ''; let method = 'pdf-text'
      for (const [i, f] of picked.entries()) {
        const r = await readDocument(f, (msg, pct) => setProgress({ msg: picked.length > 1 ? `File ${i + 1} of ${picked.length}: ${msg}` : msg, pct }))
        text += r.text + '\n'; if (r.method === 'ocr') method = 'ocr'
      }
      applyParsed({ ...parseDocument(text), method }, text)
    } catch (err) {
      setError('Could not read the document automatically (' + (err as Error).message + '). Please fill it in by hand.')
      setLines([emptyLine(projectId, defaultVat)])
    }
    setStep('confirm')
  }

  function applyParsed(d: ParsedDoc & { method: string }, text: string) {
    setParsed(d)
    const ck: Partial<Record<HeadField, true>> = {}
    if (d.date) { setDate(d.date); ck.date = true }
    if (d.docNo) { setDocNo(d.docNo); ck.docNo = true }
    const sup = matchSupplier(d, text, suppliers)
    if (sup) { setSupplierId(sup.id); if (!sup.sure) ck.supplier = true }
    const vat = d.vatMode ?? defaultVat
    if (d.vatMode) { setDefaultVat(d.vatMode); ck.vat = true }
    setCheck(ck)
    const items = budget.filter((b) => b.project_id === projectId)
    const photo = d.method === 'ocr'
    setLines(d.lines.length ? d.lines.map((l) => {
      const bi = projectId ? matchBudget(l.description, items) : null
      const c: LineDraft['check'] = {}
      if (!l.sure || photo) { c.description = true; c.quantity = true; c.doc_unit_price = true; c.unit = true }
      if (bi) c.budget_item_id = true
      return {
        ...emptyLine(projectId, vat), description: l.description, unit: l.unit,
        quantity: String(l.quantity), doc_unit_price: String(l.unitPrice), budget_item_id: bi?.id ?? '', check: c,
      }
    }) : [emptyLine(projectId, vat)])
  }

  function enterByHand() {
    setLines([emptyLine(projectId, defaultVat)])
    setStep('confirm')
  }

  function addLine() {
    const last = lines[lines.length - 1]
    setLines([...lines, emptyLine(last?.project_id ?? '', defaultVat)])
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!supplierId) { setError('Choose a supplier.'); return }
    const unchecked = lines.filter((l) => l.check && Object.keys(l.check).length).length + Object.keys(check).length
    if (unchecked && !window.confirm(`${unchecked} field group(s) read from the document are still marked yellow. Save anyway?`)) return
    if (lines.some((l) => !l.project_id || !l.description || !Number(l.quantity) || l.doc_unit_price === '')) {
      setError('Every item needs a project, description, quantity and price.'); return
    }
    const amount = paidHow === 'unpaid' ? 0 : Number(payAmount || totals.gross)
    if (paidHow !== 'unpaid' && !(amount > 0)) { setError('Enter the amount paid.'); return }
    setBusy(true)
    try {
      const { data: p, error: e1 } = await supabase.from('purchases')
        .insert({ purchase_date: date, supplier_id: supplierId, document_no: docNo || null, note: note || null })
        .select().single()
      if (e1) throw e1
      const { error: e2 } = await supabase.from('purchase_lines').insert(lines.map((l) => ({ ...draftToRow(l), purchase_id: p.id })))
      if (e2) { await supabase.from('purchases').delete().eq('id', p.id); throw e2 }
      const problems: string[] = []
      if (files.length) {
        const proj = projects.find((x) => x.id === lines[0].project_id)!
        problems.push(...await uploadDocuments(files, proj.code, proj.id, p.id, p.purchase_no))
      }
      if (paidHow !== 'unpaid') {
        const isDeposit = paidHow === 'Deposit'
        const { error: e3 } = await supabase.from('payments').insert({
          payment_date: date, type: isDeposit ? 'Deposit' : 'Payment',
          method: isDeposit ? 'Cash' : paidHow, amount,
          supplier_id: supplierId, purchase_id: p.id, project_id: lines[0].project_id,
          employee_id: paidHow === 'Employee own money' ? payer : null,
        })
        if (e3) problems.push('Payment: ' + e3.message)
      }
      nav(`/purchases/${p.id}`, { state: { saved: true, problems } })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const activeProjects = projects.filter((p) => p.status !== 'Completed')

  if (step === 'upload') return (
    <div>
      <h1>New purchase</h1>
      <div className="card">
        <div className="field"><label>Project</label>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Select project…</option>
            {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
          <div className="muted">Used for every item, and to match items to the project budget. You can change it per item later.</div>
        </div>
        <label className="upload-drop">
          <strong>📷 Take a photo of the invoice</strong>
          <span className="muted">The app reads it on your phone and fills in the details for you to check.</span>
          <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }}
            onChange={(e) => startReading(Array.from(e.target.files ?? []))} />
        </label>
        <label className="upload-drop" style={{ marginTop: 10 }}>
          <strong>📄 Choose a photo or PDF</strong>
          <span className="muted">From your phone or computer. You can pick several pages.</span>
          <input type="file" accept="image/*,application/pdf" multiple style={{ display: 'none' }}
            onChange={(e) => startReading(Array.from(e.target.files ?? []))} />
        </label>
        <p style={{ textAlign: 'center' }}><a href="#" onClick={(e) => { e.preventDefault(); enterByHand() }}>No document? Enter by hand</a></p>
      </div>
    </div>
  )

  if (step === 'reading') return (
    <div>
      <h1>New purchase</h1>
      <div className="card">
        <strong>Reading {files.map((f) => f.name).join(', ')}</strong>
        <div className="progress"><div style={{ width: `${progress.pct}%` }} /></div>
        <div className="muted">{progress.msg} The first time takes a little longer while the reader downloads (about 15 MB, then it's saved on the phone).</div>
      </div>
    </div>
  )

  const isPdf = files[0] && (files[0].type === 'application/pdf' || /\.pdf$/i.test(files[0].name))
  const docSide = files.length > 0 && (
    <div className="doc-side card">
      <strong>Document</strong>
      {isPdf
        ? <object data={previewUrl} type="application/pdf" className="doc-preview" style={{ width: '100%', height: '70vh' }}><a href={previewUrl} target="_blank" rel="noreferrer">Open the PDF</a></object>
        : <a href={previewUrl} target="_blank" rel="noreferrer"><img src={previewUrl} className="doc-preview" alt="Uploaded document" /></a>}
      {files.length > 1 && <div className="muted">+ {files.length - 1} more file(s)</div>}
    </div>
  )
  const supplierHint = parsed && !supplierId

  return (
    <div className="confirm-grid">
    {docSide}
    <form onSubmit={save} style={{ minWidth: 0 }}>
      <h1>{parsed ? 'Check and confirm' : 'New purchase'}</h1>
      {error && <div className="error">{error}</div>}
      {parsed && (
        <div className="info">
          {parsed.lines.length
            ? <>Found <strong>{parsed.lines.length} item(s)</strong>. Fields in <span style={{ background: '#fff6c7', padding: '0 4px' }}>yellow</span> were read automatically: compare them with the document. Editing a field, or pressing ✓ Checked, clears the yellow.</>
            : <>No item lines could be read. Please type the items below.</>}
          {parsed.method === 'ocr' && <> Photo reading can misread numbers, so check every price.</>}
          {parsed.docTotal != null && (
            <div style={{ marginTop: 6 }}>
              Total on the document: <strong>{azn(parsed.docTotal)} AZN</strong> · items below add up to <strong>{azn(totals.gross)} AZN</strong>
              {Math.abs(parsed.docTotal - totals.gross) <= 0.05 ? ' ✓' : Math.abs(parsed.docTotal - totals.net) <= 0.05 ? ' (matches the net total: check the VAT setting)' : ' (different: an item may be missing or misread)'}
            </div>
          )}
        </div>
      )}
      <div className="card">
        <div className="row">
          <div className={check.date ? 'field uncertain' : 'field'}><label>Date</label><input type="date" value={date} onChange={(e) => { setDate(e.target.value); unflag('date') }} required /></div>
          <div className={check.docNo ? 'field uncertain' : 'field'}><label>Invoice / receipt no.</label><input value={docNo} onChange={(e) => { setDocNo(e.target.value); unflag('docNo') }} /></div>
        </div>
        <div className={check.supplier ? 'field uncertain' : 'field'}><label>Supplier</label><SupplierPicker value={supplierId} onChange={(id) => { setSupplierId(id); unflag('supplier') }} required />
          {supplierHint && <div className="muted">Supplier not recognised{parsed.vatNo ? ` (VÖEN ${parsed.vatNo})` : ''}. Top of the document: “{parsed.headLines.slice(0, 3).join(' · ')}”. Pick it from the list or press + New.</div>}
        </div>
        <div className="field">
          <label>{files.length ? 'Add more pages or photos' : 'Photo or PDF of the receipt / invoice'}</label>
          <input type="file" accept="image/*,application/pdf" multiple
            onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])])} />
          {files.length > 0 && <div className="muted">{files.map((f) => f.name).join(', ')} <a href="#" onClick={(e) => { e.preventDefault(); setFiles([]) }}>remove</a></div>}
        </div>
        <div className={check.vat ? 'field uncertain' : 'field'} style={{ maxWidth: 260 }}><label>Prices on this document are</label>
          <select value={defaultVat} onChange={(e) => { const v = e.target.value as VatMode; setDefaultVat(v); unflag('vat'); setLines(lines.map((l) => ({ ...l, vat_mode: v }))) }}>
            {VAT_MODES.map((m) => <option key={m} value={m}>{m === 'No VAT' ? 'No VAT' : `VAT ${m.toLowerCase()}`}</option>)}
          </select>
        </div>
      </div>

      {lines.map((l, i) => (
        <LineEditor key={i} line={l} index={i}
          onChange={(nl) => setLines(lines.map((x, j) => (j === i ? nl : x)))}
          onRemove={lines.length > 1 ? () => setLines(lines.filter((_, j) => j !== i)) : undefined} />
      ))}
      <button type="button" className="secondary" onClick={addLine}>+ Add item</button>

      <div className="card" style={{ marginTop: 14 }}>
        <div><strong>Total: {azn(totals.gross)} AZN</strong> <span className="muted">(net {azn(totals.net)}, VAT {azn(totals.vat)})</span></div>
        {totals.over > 0 && <div className="warn">{totals.over} item(s) above budget price.</div>}
        <h2>How was it paid?</h2>
        <div className="row">
          <div className="field"><select value={paidHow} onChange={(e) => setPaidHow(e.target.value as PaidHow)}>
            <option value="unpaid">Not paid yet (we owe the supplier)</option>
            <option value="Cash">Company cash</option>
            <option value="Bank transfer">Bank transfer</option>
            <option value="Employee own money">Employee's own money (to be reimbursed)</option>
            <option value="Deposit">Cash deposit (returned after bank transfer)</option>
          </select></div>
          {paidHow !== 'unpaid' && <div className="field"><input type="number" step="any" inputMode="decimal" placeholder={`Amount (default ${azn(totals.gross)})`} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>}
          {paidHow === 'Employee own money' && <div className="field"><select value={payer} onChange={(e) => setPayer(e.target.value)} required>
            <option value="">Who paid?</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>}
        </div>
        <div className="field"><label>Note</label><textarea value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <button disabled={busy} className="big-btn" style={{ width: '100%' }}>{busy ? 'Saving…' : 'Confirm and save purchase'}</button>
      </div>
    </form>
    </div>
  )
}
