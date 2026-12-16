import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { EditRequest } from '../lib/types'
import { fmtDate } from '../lib/format'
import { az, azError } from '../lib/labels'

const FIELD_LABEL: Record<string, string> = {
  doc_unit_price: 'Sənəddəki vahid qiymət', quantity: 'Miqdar', vat_mode: 'ƏDV', vat_rate: 'ƏDV %', project_id: 'Layihə', budget_item_id: 'Büdcə maddəsi',
  supplier_id: 'Təchizatçı', employee_id: 'İşçi', purchase_id: 'Alış', purchase_date: 'Tarix', payment_date: 'Tarix', document_no: 'Faktura №',
  description: 'Malın adı', brand: 'Marka', category: 'Kateqoriya', unit: 'Ölçü vahidi', amount: 'Məbləğ', type: 'Növ', method: 'Üsul', note: 'Qeyd',
}

const TABLE_LABEL = { purchases: 'alış', purchase_lines: 'alış sətri', payments: 'ödəniş' }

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
    return az(String(v))
  }

  async function decide(id: string, approve: boolean) {
    setErr('')
    const { error } = await supabase.rpc('decide_edit_request', { p_id: id, p_approve: approve })
    if (error) setErr(azError(error))
    load()
  }

  return (
    <div>
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <h1>Dəyişiklik sorğuları</h1>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Həll edilənləri də göstər</label>
      </div>
      <p className="muted">{isAdmin ? 'İşçilər saxlanmış qeydləri birbaşa dəyişə bilməz. Onların sorğularını burada təsdiqləyin və ya rədd edin.' : 'Dəyişiklik sorğularınız və onların vəziyyəti.'}</p>
      {err && <div className="error">{err}</div>}
      {rows.length === 0 && <div className="card muted">Təsdiq gözləyən heç nə yoxdur.</div>}
      {rows.map((r) => {
        const cur = current[r.record_id]
        return (
          <div className="card" key={r.id}>
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <div>
                <strong>{TABLE_LABEL[r.table_name]}: {r.action === 'delete' ? 'silinmə' : 'dəyişiklik'}</strong>{' '}
                {links[r.record_id] ? <Link to={links[r.record_id]}>{String(cur?.purchase_no ?? cur?.payment_no ?? cur?.description ?? 'aç')}</Link> : <span className="muted">(qeyd artıq mövcud deyil)</span>}
                <div className="muted">Sorğu: {profiles.find((p) => p.id === r.requested_by)?.full_name}, {fmtDate(r.created_at)}{r.reason ? ` · Səbəb: ${r.reason}` : ''}</div>
              </div>
              <span className={`pill ${r.status === 'pending' ? 'notin' : r.status === 'approved' ? 'ok' : 'grey'}`}>{az(r.status)}</span>
            </div>
            {r.action === 'update' && r.changes && (
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table>
                  <thead><tr><th>Sahə</th><th>İndiki</th><th>İstənilən</th></tr></thead>
                  <tbody>{Object.entries(r.changes).filter(([k, v]) => !cur || String(cur[k] ?? '') !== String(v ?? '')).map(([k, v]) => (
                    <tr key={k}><td>{FIELD_LABEL[k] ?? k.replace(/_/g, ' ')}</td><td>{cur ? show(k, cur[k]) : ''}</td><td><strong>{show(k, v)}</strong></td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {isAdmin && r.status === 'pending' && (
              <div className="actions" style={{ marginTop: 10 }}>
                <button onClick={() => decide(r.id, true)}>Təsdiqlə</button>
                <button className="secondary" onClick={() => decide(r.id, false)}>Rədd et</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
