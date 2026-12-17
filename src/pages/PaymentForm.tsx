import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { PAYMENT_METHODS, PAYMENT_TYPES, type Payment } from '../lib/types'
import { today, azn, fmtDate } from '../lib/format'
import { changeRecord } from '../lib/changes'
import SupplierPicker from '../components/SupplierPicker'
import { az, azError } from '../lib/labels'

const HELP: Record<string, string> = {
  Payment: 'Alışlar üçün təchizatçıya ödənilən pul.',
  Deposit: 'Təchizatçıya depozit kimi verilən nağd pul. Geri qaytarılanda "Depozitin qaytarılması" qeyd edin.',
  'Deposit Return': 'Təchizatçının geri qaytardığı depozit (məsələn, bank köçürməsi gələndən sonra).',
  Refund: 'Qaytarılan mallar üçün təchizatçının geri ödədiyi pul.',
  Reimbursement: 'Öz pulunu xərcləyən işçiyə şirkətin geri ödəməsi.',
}

export default function PaymentForm() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const { profiles, projects, isAdmin, me } = useData()
  const [existing, setExisting] = useState<Payment | null>(null)
  const [purchases, setPurchases] = useState<{ id: string; purchase_no: string; supplier_id: string | null; purchase_date: string }[]>([])
  const [v, setV] = useState({
    payment_date: today(), type: 'Payment', method: 'Cash', amount: '', supplier_id: '', purchase_id: sp.get('purchase') ?? '',
    project_id: '', employee_id: '', note: '', cost_category: '',
  })
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const editing = !!id

  useEffect(() => {
    supabase.from('purchases').select('id, purchase_no, supplier_id, purchase_date').eq('status', 'confirmed').order('purchase_date', { ascending: false }).limit(1000)
      .then(({ data }) => setPurchases(data ?? []))
  }, [])

  useEffect(() => {
    if (!id) return
    supabase.from('payments').select('*').eq('id', id).single().then(({ data }) => {
      if (!data) return
      setExisting(data)
      setV({ payment_date: data.payment_date, type: data.type, method: data.method, amount: String(data.amount), supplier_id: data.supplier_id ?? '',
        purchase_id: data.purchase_id ?? '', project_id: data.project_id ?? '', employee_id: data.employee_id ?? '', note: data.note ?? '', cost_category: data.cost_category ?? '' })
    })
  }, [id])

  // Prefill supplier and project from a linked purchase.
  useEffect(() => {
    if (!v.purchase_id || editing) return
    const p = purchases.find((x) => x.id === v.purchase_id)
    if (!p) return
    supabase.from('purchase_lines').select('project_id').eq('purchase_id', p.id).limit(1).then(({ data }) =>
      setV((o) => ({ ...o, supplier_id: p.supplier_id ?? o.supplier_id, project_id: data?.[0]?.project_id ?? o.project_id })))
  }, [v.purchase_id, purchases, editing])

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value })
  const isReimb = v.type === 'Reimbursement'
  const needsEmployee = isReimb || v.method === 'Employee own money'
  const employeeId = v.employee_id || (!isReimb ? me?.id ?? '' : '')
  const methods = isReimb ? PAYMENT_METHODS.filter((m) => m !== 'Employee own money') : PAYMENT_METHODS

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('')
    if (!(Number(v.amount) > 0)) { setErr('Sıfırdan böyük məbləğ daxil edin.'); return }
    if (!isReimb && !v.supplier_id) { setErr('Təchizatçı seçin.'); return }
    if (needsEmployee && !employeeId) { setErr('İşçini seçin.'); return }
    const direct = v.type === 'Payment' && !v.purchase_id && v.cost_category ? v.cost_category : null
    if (direct && !v.project_id) { setErr('Birbaşa xərc üçün layihəni seçin.'); return }
    const row = {
      payment_date: v.payment_date, type: v.type, method: isReimb && v.method === 'Employee own money' ? 'Cash' : v.method,
      amount: Number(v.amount), supplier_id: isReimb ? null : v.supplier_id || null, purchase_id: isReimb ? null : v.purchase_id || null,
      project_id: v.project_id || null, employee_id: needsEmployee ? employeeId : null, note: v.note || null, cost_category: direct,
    }
    setBusy(true)
    if (editing && existing) {
      try {
        const r = await changeRecord(isAdmin, 'payments', existing.id, 'update', row, reason)
        setMsg(r === 'applied' ? 'Ödəniş yeniləndi.' : 'Dəyişiklik təsdiq üçün adminə göndərildi.')
      } catch (x) { setErr(azError(x)) }
      setBusy(false); return
    }
    const { data, error } = await supabase.from('payments').insert(row).select().single()
    setBusy(false)
    if (error) { setErr(azError(error)); return }
    nav(`/payments/${data.id}`)
  }

  async function del() {
    if (!existing || !confirm(isAdmin ? 'Bu ödəniş silinsin?' : 'Bu ödənişin silinməsi üçün adminə sorğu göndərilsin?')) return
    try {
      const r = await changeRecord(isAdmin, 'payments', existing.id, 'delete', null, reason)
      if (r === 'applied') nav('/payments'); else setMsg('Silmə sorğusu adminə göndərildi.')
    } catch (x) { setErr(azError(x)) }
  }

  return (
    <form onSubmit={save}>
      <h1>{editing ? existing?.payment_no ?? 'Ödəniş' : 'Yeni ödəniş'}</h1>
      {existing && <p className="muted">Qeyd edilib: {fmtDate(existing.created_at)}, {profiles.find((p) => p.id === existing.recorded_by)?.full_name}{existing.purchase_id && <> · <Link to={`/purchases/${existing.purchase_id}`}>alışı aç</Link></>}</p>}
      {err && <div className="error">{err}</div>}
      {msg && <div className="notice">{msg}</div>}
      <div className="card">
        <div className="row">
          <div className="field"><label>Növ</label><select value={v.type} onChange={set('type')}>{PAYMENT_TYPES.map((t) => <option key={t} value={t}>{az(t)}</option>)}</select></div>
          <div className="field"><label>Tarix</label><input type="date" value={v.payment_date} onChange={set('payment_date')} required /></div>
          <div className="field"><label>Məbləğ (AZN)</label><input type="number" step="any" min="0" inputMode="decimal" value={v.amount} onChange={set('amount')} required /></div>
        </div>
        <p className="muted">{HELP[v.type]}</p>
        <div className="row">
          <div className="field"><label>Üsul</label><select value={v.method} onChange={set('method')}>{methods.map((m) => <option key={m} value={m}>{az(m)}</option>)}</select></div>
          {needsEmployee && <div className="field"><label>{isReimb ? 'Pulu qaytarılan işçi' : 'Ödəyən işçi'}</label>
            <select value={employeeId} onChange={set('employee_id')}><option value="">Seçin…</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>}
        </div>
        {!isReimb && <>
          <div className="field"><label>Təchizatçı</label><SupplierPicker value={v.supplier_id} onChange={(s) => setV({ ...v, supplier_id: s })} /></div>
          <div className="row">
            <div className="field"><label>Hansı alış üçün (istəyə bağlı)</label><select value={v.purchase_id} onChange={set('purchase_id')}>
              <option value="">—</option>
              {purchases.filter((p) => !v.supplier_id || p.supplier_id === v.supplier_id || p.id === v.purchase_id).map((p) => <option key={p.id} value={p.id}>{p.purchase_no} · {fmtDate(p.purchase_date)}</option>)}
            </select></div>
            <div className="field"><label>Layihə (istəyə bağlı)</label><select value={v.project_id} onChange={set('project_id')}><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div>
          </div>
        </>}
        {v.type === 'Payment' && !v.purchase_id && (
          <div className="field"><label>Bu ödəniş nə üçündür?</label>
            <select value={v.cost_category} onChange={set('cost_category')}>
              <option value="">Alış(lar) üçün ödəniş (fakturası ayrıca yazılıb)</option>
              <option value="Labour">İşçilik: usta / briqada (birbaşa xərc)</option>
              <option value="Transport">Nəqliyyat: sürücü / daşınma (birbaşa xərc)</option>
              <option value="Materials">Material, fakturasız (birbaşa xərc)</option>
              <option value="Other">Digər birbaşa xərc</option>
            </select>
            {v.cost_category && <div className="muted">Bu məbləğ layihənin {az(v.cost_category === 'Materials' ? 'Materials' : v.cost_category)} xərcinə yazılacaq. Ustanı və ya sürücünü "Təchizatçı" kimi seçin.</div>}
          </div>
        )}
        <div className="field"><label>Qeyd</label><textarea value={v.note} onChange={set('note')} /></div>
        {editing && !isAdmin && <div className="field"><label>Dəyişikliyin səbəbi (adminə göndərilir)</label><input value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
        <div className="actions">
          <button disabled={busy}>{editing ? (isAdmin ? 'Yadda saxla' : 'Təsdiqə göndər') : `Ödənişi yadda saxla${v.amount ? ` (${azn(Number(v.amount))} AZN)` : ''}`}</button>
          {editing && <button type="button" className="danger" onClick={del}>{isAdmin ? 'Sil' : 'Silmə sorğusu'}</button>}
        </div>
      </div>
    </form>
  )
}
