import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { DocumentRow, EditRequest, LineChecked, Payment, Purchase } from '../lib/types'
import { azn, fmtDate, pct } from '../lib/format'
import { openDocument, uploadDocuments } from '../lib/upload'
import { changeRecord } from '../lib/changes'
import LineEditor, { draftToRow, type LineDraft } from '../components/LineEditor'
import SupplierPicker from '../components/SupplierPicker'
import { CheckPill } from './Purchases'

export default function PurchaseDetail() {
  const { id } = useParams()
  const loc = useLocation()
  const nav = useNavigate()
  const { isAdmin, profiles, suppliers, projects } = useData()
  const [p, setP] = useState<Purchase | null>(null)
  const [lines, setLines] = useState<LineChecked[]>([])
  const [docs, setDocs] = useState<DocumentRow[]>([])
  const [pays, setPays] = useState<Payment[]>([])
  const [reqs, setReqs] = useState<EditRequest[]>([])
  const [msg, setMsg] = useState<string>((loc.state as { saved?: boolean })?.saved ? 'Purchase saved.' : '')
  const [err, setErr] = useState<string>(((loc.state as { problems?: string[] })?.problems ?? []).join(' · '))
  const [editLine, setEditLine] = useState<{ id: string; draft: LineDraft } | null>(null)
  const [editHead, setEditHead] = useState<null | { purchase_date: string; supplier_id: string; document_no: string; note: string }>(null)
  const [reason, setReason] = useState('')

  const load = useCallback(async () => {
    const [a, b, c, d, e] = await Promise.all([
      supabase.from('purchases').select('*').eq('id', id).maybeSingle(),
      supabase.from('purchase_lines_checked').select('*').eq('purchase_id', id).order('created_at'),
      supabase.from('documents').select('*').eq('purchase_id', id).order('created_at'),
      supabase.from('payments').select('*').eq('purchase_id', id).order('payment_date'),
      supabase.from('edit_requests').select('*').eq('status', 'pending'),
    ])
    setP(a.data); setLines((b.data as LineChecked[]) ?? []); setDocs(c.data ?? []); setPays(d.data ?? [])
    const lineIds = new Set((b.data ?? []).map((l) => l.id))
    setReqs((e.data ?? []).filter((r) => r.record_id === id || lineIds.has(r.record_id) || (d.data ?? []).some((x) => x.id === r.record_id)))
  }, [id])
  useEffect(() => { load() }, [load])

  if (!p) return <p className="muted">Loading…</p>
  const supplier = suppliers.find((s) => s.id === p.supplier_id)
  const by = profiles.find((x) => x.id === p.recorded_by)
  const total = lines.reduce((a, l) => a + Number(l.gross_total), 0)
  const paid = pays.filter((x) => x.type === 'Payment').reduce((a, x) => a + Number(x.amount), 0)

  async function run(fn: () => Promise<'applied' | 'requested'>, after?: () => void) {
    setErr(''); setMsg('')
    try {
      const r = await fn()
      setMsg(r === 'applied' ? 'Change saved.' : 'Request sent to the admin for approval.')
      setReason(''); after?.(); load()
    } catch (e) { setErr((e as Error).message) }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length || !p) return
    const proj = projects.find((x) => x.id === lines[0]?.project_id)
    if (!proj) return
    const errs = await uploadDocuments(Array.from(files), proj.code, proj.id, p.id, p.purchase_no)
    if (errs.length) setErr(errs.join(' · ')); else setMsg('Document added.')
    load()
  }

  const reasonBox = !isAdmin && (
    <div className="field"><label>Reason for the change (sent to admin)</label><input value={reason} onChange={(e) => setReason(e.target.value)} /></div>
  )

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>{p.purchase_no}</h1>
        <div className="actions">
          <Link className="btn secondary" to={`/payments/new?purchase=${p.id}`}>+ Add payment</Link>
          <button className="secondary" onClick={() => setEditHead({ purchase_date: p.purchase_date, supplier_id: p.supplier_id ?? '', document_no: p.document_no ?? '', note: p.note ?? '' })}>Edit details</button>
          <button className="danger" onClick={() => { if (confirm(isAdmin ? 'Delete this whole purchase?' : 'Ask the admin to delete this whole purchase?')) run(() => changeRecord(isAdmin, 'purchases', p.id, 'delete', null, reason), () => isAdmin && nav('/purchases')) }}>{isAdmin ? 'Delete' : 'Request delete'}</button>
        </div>
      </div>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="error">{err}</div>}
      {reqs.length > 0 && <div className="warn" style={{ background: 'var(--amber-bg)', color: '#8a6d00' }}>{reqs.length} change request(s) waiting for approval. <Link to="/approvals">View</Link></div>}

      {editHead ? (
        <div className="card">
          <div className="row">
            <div className="field"><label>Date</label><input type="date" value={editHead.purchase_date} onChange={(e) => setEditHead({ ...editHead, purchase_date: e.target.value })} /></div>
            <div className="field"><label>Invoice / receipt no.</label><input value={editHead.document_no} onChange={(e) => setEditHead({ ...editHead, document_no: e.target.value })} /></div>
          </div>
          <div className="field"><label>Supplier</label><SupplierPicker value={editHead.supplier_id} onChange={(v) => setEditHead({ ...editHead, supplier_id: v })} /></div>
          <div className="field"><label>Note</label><textarea value={editHead.note} onChange={(e) => setEditHead({ ...editHead, note: e.target.value })} /></div>
          {reasonBox}
          <div className="actions">
            <button onClick={() => run(() => changeRecord(isAdmin, 'purchases', p.id, 'update', { ...editHead, document_no: editHead.document_no || null, note: editHead.note || null }, reason), () => setEditHead(null))}>{isAdmin ? 'Save' : 'Send for approval'}</button>
            <button className="secondary" onClick={() => setEditHead(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="card row">
          <div><label>Date</label>{fmtDate(p.purchase_date)}</div>
          <div><label>Supplier</label>{supplier?.name}</div>
          <div><label>Invoice / receipt</label>{p.document_no || '—'}</div>
          <div><label>Recorded by</label>{by?.full_name}</div>
          <div><label>Total</label><strong>{azn(total)} AZN</strong></div>
          <div><label>Paid to supplier</label>{azn(paid)} AZN</div>
          {p.note && <div style={{ flexBasis: '100%' }}><label>Note</label>{p.note}</div>}
        </div>
      )}

      <h2>Documents</h2>
      <div className="card">
        <div className="thumbs">
          {docs.map((d) => <a key={d.id} href="#" onClick={(e) => { e.preventDefault(); openDocument(d.storage_path) }}>📄 {d.file_name}</a>)}
          {docs.length === 0 && <span className="muted">No documents yet.</span>}
        </div>
        <div style={{ marginTop: 10 }}><label>Add photo or PDF</label><input type="file" accept="image/*,application/pdf" multiple onChange={(e) => addFiles(e.target.files)} /></div>
      </div>

      <h2>Items</h2>
      {editLine && (
        <div>
          <LineEditor line={editLine.draft} index={lines.findIndex((l) => l.id === editLine.id)} onChange={(d) => setEditLine({ ...editLine, draft: d })} />
          {reasonBox}
          <div className="actions" style={{ marginBottom: 14 }}>
            <button onClick={() => run(() => changeRecord(isAdmin, 'purchase_lines', editLine.id, 'update', draftToRow(editLine.draft), reason), () => setEditLine(null))}>{isAdmin ? 'Save item' : 'Send for approval'}</button>
            <button className="secondary" onClick={() => setEditLine(null)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Project</th><th>Item</th><th>Brand</th><th className="num">Qty</th><th className="num">Price on doc</th><th>VAT</th><th className="num">Net unit</th><th className="num">Budget unit</th><th className="num">Diff</th><th className="num">Total</th><th>Check</th><th></th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className={l.budget_check === 'Over budget' ? 'over' : ''}>
                <td>{l.project_code}</td><td>{l.description}</td><td>{l.brand}</td>
                <td className="num">{Number(l.quantity)} {l.unit}</td><td className="num">{azn(l.doc_unit_price)}</td>
                <td>{l.vat_mode}{l.vat_mode !== 'No VAT' ? ` ${Math.round(Number(l.vat_rate) * 100)}%` : ''}</td>
                <td className="num">{azn(l.net_unit_price)}</td><td className="num">{azn(l.budget_unit_price)}</td>
                <td className="num">{pct(l.price_diff_pct)}</td><td className="num">{azn(l.gross_total)}</td>
                <td><CheckPill s={l.budget_check} /></td>
                <td className="actions">
                  <button className="small secondary" onClick={() => setEditLine({ id: l.id, draft: {
                    project_id: l.project_id, budget_item_id: l.budget_item_id ?? '', description: l.description, brand: l.brand ?? '',
                    category: l.category, unit: l.unit, quantity: String(l.quantity), doc_unit_price: String(l.doc_unit_price),
                    vat_mode: l.vat_mode, vat_rate: String(Math.round(Number(l.vat_rate) * 10000) / 100) } })}>Edit</button>
                  {lines.length > 1 && <button className="small secondary" onClick={() => { if (confirm('Delete this item?')) run(() => changeRecord(isAdmin, 'purchase_lines', l.id, 'delete', null, reason)) }}>Delete</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Payments for this purchase</h2>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>No</th><th>Date</th><th>Type</th><th>Method</th><th>Employee</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {pays.map((x) => <tr key={x.id}><td><Link to={`/payments/${x.id}`}>{x.payment_no}</Link></td><td>{fmtDate(x.payment_date)}</td><td>{x.type}</td><td>{x.method}</td><td>{profiles.find((pp) => pp.id === x.employee_id)?.full_name}</td><td className="num">{azn(x.amount)}</td></tr>)}
            {pays.length === 0 && <tr><td colSpan={6} className="muted">Not paid yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
