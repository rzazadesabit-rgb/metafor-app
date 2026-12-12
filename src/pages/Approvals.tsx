import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { EditRequest } from '../lib/types'
import { fmtDate } from '../lib/format'

const FIELD_LABEL: Record<string, string> = {
  doc_unit_price: 'Unit price on document', quantity: 'Quantity', vat_mode: 'VAT', vat_rate: 'VAT %', project_id: 'Project', budget_item_id: 'Budget item',
  supplier_id: 'Supplier', employee_id: 'Employee', purchase_id: 'Purchase', purchase_date: 'Date', payment_date: 'Date', document_no: 'Invoice no.',
}

const TABLE_LABEL = { purchases: 'Purchase', purchase_lines: 'Purchase item', payments: 'Payment' }

export default function Approvals() {
  const { isAdmin, profiles, projects, suppliers, budget } = useData()
  const [rows, setRows] = useState<EditRequest[]>([])
  const [current, setCurrent] = useState<Record<string, Record<string, unknown>>>({})
  const [links, setLinks] = useState<Record<string, string>>({})
  const [showAll, setShowAll] = useState(false)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    let q = supabase.from('edit_requests').select('*').order('created_at', { ascending: false }).limit(200)
    if (!showAll) q = q.eq('status', 'pending')
    const { data } = await q
    const reqs = (data as EditRequest[]) ?? []
    setRows(reqs)
    const cur: Record<string, Record<string, unknown>> = {}
    const lk: Record<string, string> = {}
    for (const t of ['purchases', 'purchase_lines', 'payments'] as const) {
      const ids = reqs.filter((r) => r.table_name === t).map((r) => r.record_id)
      if (!ids.length) continue
      const { data: recs } = await supabase.from(t).select('*').in('id', ids)
      for (const r of recs ?? []) {
        cur[r.id] = r
        lk[r.id] = t === 'payments' ? `/payments/${r.id}` : `/purchases/${t === 'purchases' ? r.id : r.purchase_id}`
      }
    }
    setCurrent(cur); setLinks(lk)
  }, [showAll])
  useEffect(() => { load() }, [load])

  const show = (k: string, v: unknown) => {
    if (v == null || v === '') return '—'
    if (k === 'project_id') return projects.find((p) => p.id === v)?.code ?? String(v)
    if (k === 'supplier_id') return suppliers.find((p) => p.id === v)?.name ?? String(v)
    if (k === 'employee_id') return profiles.find((p) => p.id === v)?.full_name ?? String(v)
    if (k === 'budget_item_id') return budget.find((p) => p.id === v)?.item_code ?? String(v)
    if (k === 'vat_rate') return `${Math.round(Number(v) * 10000) / 100}%`
    if (k.endsWith('_date')) return fmtDate(String(v))
    return String(v)
  }

  async function decide(id: string, approve: boolean) {
    setErr('')
    const { error } = await supabase.rpc('decide_edit_request', { p_id: id, p_approve: approve })
    if (error) setErr(error.message)
    load()
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Change requests</h1>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show decided too</label>
      </div>
      <p className="muted">{isAdmin ? 'Employees cannot change saved records directly. Approve or reject their requests here.' : 'Your change requests and their status.'}</p>
      {err && <div className="error">{err}</div>}
      {rows.length === 0 && <div className="card muted">Nothing waiting for approval.</div>}
      {rows.map((r) => {
        const cur = current[r.record_id]
        return (
          <div className="card" key={r.id}>
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <div>
                <strong>{r.action === 'delete' ? 'Delete' : 'Change'} {TABLE_LABEL[r.table_name]}</strong>{' '}
                {links[r.record_id] ? <Link to={links[r.record_id]}>{String(cur?.purchase_no ?? cur?.payment_no ?? cur?.description ?? 'open')}</Link> : <span className="muted">(record no longer exists)</span>}
                <div className="muted">Requested by {profiles.find((p) => p.id === r.requested_by)?.full_name} on {fmtDate(r.created_at)}{r.reason ? ` · Reason: ${r.reason}` : ''}</div>
              </div>
              <span className={`pill ${r.status === 'pending' ? 'notin' : r.status === 'approved' ? 'ok' : 'grey'}`}>{r.status}</span>
            </div>
            {r.action === 'update' && r.changes && (
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table>
                  <thead><tr><th>Field</th><th>Now</th><th>Requested</th></tr></thead>
                  <tbody>{Object.entries(r.changes).filter(([k, v]) => !cur || String(cur[k] ?? '') !== String(v ?? '')).map(([k, v]) => (
                    <tr key={k}><td>{FIELD_LABEL[k] ?? k.replace(/_/g, ' ')}</td><td>{cur ? show(k, cur[k]) : ''}</td><td><strong>{show(k, v)}</strong></td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {isAdmin && r.status === 'pending' && (
              <div className="actions" style={{ marginTop: 10 }}>
                <button onClick={() => decide(r.id, true)}>Approve</button>
                <button className="secondary" onClick={() => decide(r.id, false)}>Reject</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
