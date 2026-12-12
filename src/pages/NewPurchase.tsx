import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'
import { today, azn } from '../lib/format'
import { round2 } from '../lib/vat'
import { VAT_MODES, type VatMode } from '../lib/types'
import SupplierPicker from '../components/SupplierPicker'
import LineEditor, { draftToRow, emptyLine, lineCalc, type LineDraft } from '../components/LineEditor'
import { uploadDocuments } from '../lib/upload'

type PaidHow = 'unpaid' | 'Cash' | 'Bank transfer' | 'Employee own money' | 'Deposit'

export default function NewPurchase() {
  const { projects, budget, me, profiles } = useData()
  const nav = useNavigate()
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

  function addLine() {
    const last = lines[lines.length - 1]
    setLines([...lines, emptyLine(last?.project_id ?? '', defaultVat)])
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!supplierId) { setError('Choose a supplier.'); return }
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

  return (
    <form onSubmit={save}>
      <h1>New purchase</h1>
      {error && <div className="error">{error}</div>}
      <div className="card">
        <div className="row">
          <div className="field"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
          <div className="field"><label>Invoice / receipt no.</label><input value={docNo} onChange={(e) => setDocNo(e.target.value)} /></div>
        </div>
        <div className="field"><label>Supplier</label><SupplierPicker value={supplierId} onChange={setSupplierId} required /></div>
        <div className="field">
          <label>Photo or PDF of the receipt / invoice</label>
          <input type="file" accept="image/*,application/pdf" multiple capture="environment"
            onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])])} />
          {files.length > 0 && <div className="muted">{files.map((f) => f.name).join(', ')} <a href="#" onClick={(e) => { e.preventDefault(); setFiles([]) }}>clear</a></div>}
        </div>
        <div className="field" style={{ maxWidth: 260 }}><label>Prices on this document are</label>
          <select value={defaultVat} onChange={(e) => { const v = e.target.value as VatMode; setDefaultVat(v); setLines(lines.map((l) => ({ ...l, vat_mode: v }))) }}>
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
        <button disabled={busy} className="big-btn" style={{ width: '100%' }}>{busy ? 'Saving…' : 'Save purchase'}</button>
      </div>
    </form>
  )
}
