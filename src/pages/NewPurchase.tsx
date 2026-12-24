import { normUnit } from '../lib/units'
import { serverCall } from '../lib/server'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useData } from '../lib/data'
import { supabase } from '../lib/supabase'
import { today, azn } from '../lib/format'
import { round2 } from '../lib/vat'
import { VAT_MODES, type ClaudeDraft, type VatMode } from '../lib/types'
import { Truck } from 'lucide-react'
import SupplierPicker from '../components/SupplierPicker'
import UploadPreview from '../components/UploadPreview'
import LineEditor, { draftToRow, emptyLine, lineCalc, type LineDraft } from '../components/LineEditor'
import { uploadDocuments } from '../lib/upload'
import { readDocument } from '../lib/ocr'
import { matchBudget, matchSupplier, parseDocument, type ParsedDoc } from '../lib/docparse'
import { az, azError } from '../lib/labels'

type Step = 'upload' | 'reading' | 'confirm'
type HeadField = 'date' | 'docNo' | 'supplier' | 'vat'

type PaidHow = 'unpaid' | 'Cash' | 'Bank transfer' | 'Employee own money' | 'Deposit'

export default function NewPurchase() {
  const { projects, budget, me, profiles, suppliers, reload } = useData()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const draftId = sp.get('draft')
  const [draftDocs, setDraftDocs] = useState<{ id: string; storage_path: string; file_name: string; url: string }[]>([])
  const [draftNo, setDraftNo] = useState('')
  const [draftInfo, setDraftInfo] = useState<{ supplierName: string | null; vatNo: string | null; notes: string | null; paidHint: string | null; error: string | null; total: number | null } | null>(null)
  const [draftLoaded, setDraftLoaded] = useState(false)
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
  const [transportOwn, setTransportOwn] = useState(false)
  const [picked, setPicked] = useState<{ files: File[]; mode: 'claude' | 'self' } | null>(null)
  const [claudeNote, setClaudeNote] = useState('')
  const [discount, setDiscount] = useState('')
  const [currency, setCurrency] = useState<'AZN' | 'USD' | 'EUR'>('AZN')
  const [fxRate, setFxRate] = useState('')
  const [fxNote, setFxNote] = useState('')
  const [ownNote, setOwnNote] = useState('')
  const [transportAmount, setTransportAmount] = useState('')
  const [docType, setDocType] = useState('Materials')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Mərkəzi Bank rate for the invoice date; it can be overwritten by hand.
  useEffect(() => {
    if (currency === 'AZN' || !date) { setFxNote(''); return }
    let gone = false
    setFxNote('Kurs yüklənir…')
    serverCall<{ USD: number; EUR: number; date: string }>(`/fx?date=${date}`)
      .then((r) => { if (gone) return; setFxRate(String(r[currency])); setFxNote(`Mərkəzi Bankın ${r.date.split('-').reverse().join('.')} kursu`) })
      .catch((e) => { if (!gone) setFxNote(e instanceof Error ? e.message : 'Kurs tapılmadı. Əl ilə yazın.') })
    return () => { gone = true }
  }, [currency, date])
  const rate = currency === 'AZN' ? 1 : Number(fxRate) || 0

  // Transport cost on this document becomes one extra line of type "Nəqliyyat" on the main project.
  const transportLine = useMemo<LineDraft | null>(() => {
    const amt = Number(transportAmount)
    if (transportOwn || !(amt > 0)) return null
    return { ...emptyLine(lines[0]?.project_id ?? '', defaultVat), category: 'Transport', description: 'Nəqliyyat (daşınma)', unit: 'xidmət', quantity: '1', doc_unit_price: String(amt) }
  }, [transportOwn, transportAmount, lines, defaultVat])
  // A discount on the whole document is spread over the goods (not transport) in proportion to their price,
  // so costs and the budget check use what was really paid.
  const goodsGross = useMemo(() => round2(lines.reduce((a, l) => a + lineCalc(l, null).gross, 0)), [lines])
  const disc = Math.max(0, Number(discount) || 0)
  const discFactor = disc > 0 && goodsGross > 0 && disc < goodsGross ? (goodsGross - disc) / goodsGross : 1
  const allLines = useMemo(() => {
    // Prices are stored in AZN: the document's price (after discount) times the rate; the document price is kept too.
    const r4 = (n: number) => Math.round(n * 10000) / 10000
    const goods = discFactor === 1 && rate === 1 ? lines : lines.map((l) => {
      const doc = (Number(l.doc_unit_price) || 0) * discFactor
      return { ...l, doc_unit_price: String(r4(doc * rate)), orig_unit_price: rate !== 1 ? String(r4(doc)) : undefined }
    })
    return transportLine ? [...goods, transportLine] : goods
  }, [lines, transportLine, discFactor, rate])

  // the same total in the document's currency (for comparing with the document)
  const docSum = (g: number) => (currency === 'AZN' || !(rate > 0) ? g : round2((g - (transportLine ? lineCalc(transportLine, null).gross : 0)) / rate))
  const totals = useMemo(() => {
    let net = 0, vat = 0, gross = 0, over = 0
    for (const l of allLines) {
      const bi = budget.find((b) => b.id === l.budget_item_id)
      const c = lineCalc(l, bi?.unit_price)
      net += c.netTotal; vat += c.vat; gross += c.gross
      if (c.status === 'Over budget' && Number(l.quantity) && Number(l.doc_unit_price)) over++
    }
    return { net: round2(net), vat: round2(vat), gross: round2(gross), over }
  }, [allLines, budget])

  useEffect(() => {
    if (!files[0]) { setPreviewUrl(''); return }
    const u = URL.createObjectURL(files[0]); setPreviewUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [files])

  // Opening a purchase that Claude read (or is still waiting to be read): fill the form from purchases.draft.
  useEffect(() => {
    if (!draftId || draftLoaded || !suppliers.length && !projects.length) return
    setDraftLoaded(true)
    ;(async () => {
      const { data: p, error: e } = await supabase.from('purchases').select('*, documents(id, storage_path, file_name)').eq('id', draftId).maybeSingle()
      if (e || !p) { setError(e ? azError(e) : 'Bu qaralama tapılmadı.'); setStep('confirm'); return }
      if (p.status === 'confirmed') { nav(`/purchases/${p.id}`, { replace: true }); return }
      setDraftNo(p.purchase_no)
      if (p.claude_note) setOwnNote(p.claude_note)
      if (p.currency && p.currency !== 'AZN') { setCurrency(p.currency); if (p.fx_rate && Number(p.fx_rate) !== 1) setFxRate(String(p.fx_rate)) }
      else if (p.draft?.currency && p.draft.currency !== 'AZN') setCurrency(p.draft.currency)
      if (p.discount_amount != null) setDiscount(String(p.discount_amount)); else if (p.draft?.discount) setDiscount(String(p.draft.discount))
      setTransportOwn(!!p.transport_own); if (p.transport_amount != null) setTransportAmount(String(p.transport_amount))
      const docs = await Promise.all((p.documents ?? []).map(async (d: { id: string; storage_path: string; file_name: string }) => {
        const { data } = await supabase.storage.from('documents').createSignedUrl(d.storage_path, 3600)
        return { ...d, url: data?.signedUrl ?? '' }
      }))
      setDraftDocs(docs)
      const pid = p.draft_project_id ?? ''
      setProjectId(pid)
      const d: ClaudeDraft = p.draft ?? {}
      const unsure = new Set(d.unsure_fields ?? [])
      const ck: Partial<Record<HeadField, true>> = {}
      if (d.date) { setDate(d.date); if (unsure.has('date')) ck.date = true }
      if (d.document_no) { setDocNo(d.document_no); if (unsure.has('document_no')) ck.docNo = true }
      const vat: VatMode = d.vat_mode ?? 'Excluded'
      setDefaultVat(vat); if (!d.vat_mode || unsure.has('vat_mode')) ck.vat = true
      const vatNo = d.supplier_vat_no?.replace(/\D/g, '') || null
      const sup = matchSupplier({ docNo: null, date: null, vatNo, vatMode: null, docTotal: null, lines: [], headLines: [] }, d.supplier_name ?? '', suppliers)
      if (sup) { setSupplierId(sup.id); if (!sup.sure) ck.supplier = true }
      setCheck(ck)
      setDraftInfo({ supplierName: d.supplier_name ?? null, vatNo, notes: d.notes ?? null, paidHint: d.paid_hint ?? null, error: p.ai_error, total: d.doc_total ?? null })
      const items = budget.filter((b) => b.project_id === pid)
      const rate = d.vat_rate != null ? String(d.vat_rate > 1 ? d.vat_rate : d.vat_rate * 100) : null
      setLines(d.lines?.length ? d.lines.map((l) => {
        // Claude links the line to a budget item when it can; otherwise guess by shared words
        const bi = (l.budget_item_id && items.find((b) => b.id === l.budget_item_id)) || (pid ? matchBudget(l.description, items) : null)
        const c: LineDraft['check'] = {}
        if (l.unsure) { c.description = true; c.quantity = true; c.doc_unit_price = true; c.unit = true }
        // budget line is no longer shown as a field, so it is not marked for checking
        const base = emptyLine(pid, vat)
        return { ...base, description: l.description, brand: l.brand ?? '', unit: normUnit(l.unit || base.unit), vat_rate: rate ?? base.vat_rate,
          quantity: String(l.quantity), doc_unit_price: String(l.unit_price), budget_item_id: bi?.id ?? '', check: c }
      }) : [emptyLine(pid, vat)])
      setStep('confirm')
    })()
  }, [draftId, draftLoaded, suppliers, projects, budget, nav])

  // Upload only: Claude reads the document later and someone confirms it on the "Təsdiq gözləyənlər" page.
  async function sendToClaude(picked: File[]) {
    if (!picked.length) return
    setError('')
    const proj = projects.find((x) => x.id === projectId)
    if (!proj) { setError('Əvvəlcə layihəni seçin.'); return }
    setBusy(true)
    try {
      const { data: p, error: e1 } = await supabase.from('purchases')
        .insert({ status: 'reading', draft_project_id: proj.id, purchase_date: today(), transport_own: transportOwn, transport_amount: transportOwn ? null : Number(transportAmount) || null, claude_note: claudeNote.trim() || null }).select().single()
      if (e1) throw e1
      const problems = await uploadDocuments(picked, proj.code, proj.id, p.id, p.purchase_no)
      if (problems.length === picked.length) { await supabase.from('purchases').delete().eq('id', p.id); throw new Error(problems.join(' · ')) }
      nav('/pending', { state: { sent: `${p.purchase_no}: sənəd göndərildi. Claude oxuyandan sonra burada "Yoxla və təsdiqlə" düyməsi çıxacaq.${problems.length ? ' Bəzi fayllar yüklənmədi: ' + problems.join(' · ') : ''}` } })
    } catch (err) {
      setError(azError(err)); setBusy(false)
    }
  }

  async function addSupplierFromDraft() {
    if (!draftInfo?.supplierName) return
    const { data, error: e } = await supabase.from('suppliers').insert({ name: draftInfo.supplierName, vat_no: draftInfo.vatNo }).select().single()
    if (e) { setError(azError(e)); return }
    await reload(); setSupplierId(data.id); unflag('supplier')
  }

  async function startReading(picked: File[]) {
    if (!picked.length) return
    setFiles(picked)
    setError('')
    setStep('reading')
    setProgress({ msg: 'Başlayır…', pct: 1 })
    try {
      let text = ''; let method = 'pdf-text'
      for (const [i, f] of picked.entries()) {
        const r = await readDocument(f, (msg, pct) => setProgress({ msg: picked.length > 1 ? `Fayl ${i + 1} / ${picked.length}: ${msg}` : msg, pct }))
        text += r.text + '\n'; if (r.method === 'ocr') method = 'ocr'
      }
      applyParsed({ ...parseDocument(text), method }, text)
    } catch (err) {
      setError('Sənədi avtomatik oxumaq alınmadı (' + azError(err) + '). Zəhmət olmasa əl ilə doldurun.')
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
      // budget line is no longer shown as a field, so it is not marked for checking
      return {
        ...emptyLine(projectId, vat), description: l.description, unit: normUnit(l.unit),
        quantity: String(l.quantity), doc_unit_price: String(l.unitPrice), budget_item_id: bi?.id ?? '', check: c,
      }
    }) : [emptyLine(projectId, vat)])
  }

  function enterByHand() {
    setLines([emptyLine(projectId, defaultVat)])
    setStep('confirm')
  }

  // "Ləğv et" on the manual / self-read form (Sabit, Dec 25): drop what was typed and go back to the upload screen.
  function cancelEntry() {
    const typed = supplierId || docNo || note || discount || transportAmount ||
      lines.some((l) => l.description || l.quantity || l.doc_unit_price)
    if (typed && !window.confirm('Doldurduqlarınız silinsin və alış yadda saxlanılmasın?')) return
    setLines([emptyLine(projectId, defaultVat)]); setSupplierId(''); setDocNo(''); setNote(''); setDiscount('')
    setTransportAmount(''); setTransportOwn(false); setPaidHow('unpaid'); setPayAmount(''); setCurrency('AZN'); setFxRate('')
    setParsed(null); setCheck({}); setFiles([]); setError(''); setDate(today())
    setStep('upload')
  }

  function addLine() {
    const last = lines[lines.length - 1]
    setLines([...lines, emptyLine(last?.project_id ?? '', defaultVat)])
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (!supplierId) { setError('Təchizatçı seçin.'); return }
    const unchecked = lines.filter((l) => l.check && Object.keys(l.check).length).length + Object.keys(check).length
    if (unchecked && !window.confirm(`Sənəddən oxunan ${unchecked} sahə qrupu hələ sarı rəngdədir. Yenə də yadda saxlansın?`)) return
    if (lines.some((l) => !l.project_id || !l.description || !Number(l.quantity) || l.doc_unit_price === '')) {
      setError('Hər malın layihəsi, adı, miqdarı və qiyməti olmalıdır.'); return
    }
    if (docNo.trim()) {
      let q = supabase.from('purchases').select('purchase_no, purchase_date').eq('supplier_id', supplierId).ilike('document_no', docNo.trim()).eq('status', 'confirmed')
      if (draftId) q = q.neq('id', draftId)
      const { data: dup } = await q.limit(1)
      if (dup?.length && !window.confirm(`Diqqət: bu təchizatçının №${docNo.trim()} sənədi artıq yazılıb (${dup[0].purchase_no}, ${dup[0].purchase_date}). Eyni fakturanı iki dəfə yazmırsınız? Yenə də yadda saxlansın?`)) return
    }
    const amount = paidHow === 'unpaid' ? 0 : Number(payAmount || totals.gross)
    if (paidHow !== 'unpaid' && !(amount > 0)) { setError('Ödənilən məbləği daxil edin.'); return }
    if (disc > 0 && discFactor === 1) { setError('Endirim malların cəmindən az olmalıdır.'); return }
    if (currency !== 'AZN' && !(rate > 0)) { setError(`${currency} kursunu yazın.`); return }
    setBusy(true)
    try {
      let p: { id: string; purchase_no: string }
      if (draftId) {
        const { data: ins, error: e2 } = await supabase.from('purchase_lines').insert(allLines.map((l) => ({ ...draftToRow(l), purchase_id: draftId }))).select('id')
        if (e2) throw e2
        const { data: up, error: e1 } = await supabase.from('purchases')
          .update({ purchase_date: date, supplier_id: supplierId, document_no: docNo || null, note: note || null, status: 'confirmed', currency, fx_rate: rate, discount_amount: discFactor !== 1 ? disc : null, transport_own: transportOwn, transport_amount: transportOwn ? null : Number(transportAmount) || null, reject_reason: null })
          .eq('id', draftId).neq('status', 'confirmed').select().single()
        if (e1 || !up) { await supabase.from('purchase_lines').delete().in('id', (ins ?? []).map((x) => x.id)); throw e1 ?? new Error('Bu alış artıq təsdiqlənib.') }
        p = up
      } else {
        const { data: created, error: e1 } = await supabase.from('purchases')
          .insert({ purchase_date: date, supplier_id: supplierId, document_no: docNo || null, note: note || null, currency, fx_rate: rate, discount_amount: discFactor !== 1 ? disc : null, transport_own: transportOwn, transport_amount: transportOwn ? null : Number(transportAmount) || null })
          .select().single()
        if (e1) throw e1
        const { error: e2 } = await supabase.from('purchase_lines').insert(allLines.map((l) => ({ ...draftToRow(l), purchase_id: created.id })))
        if (e2) { await supabase.from('purchases').delete().eq('id', created.id); throw e2 }
        p = created
      }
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
        if (e3) problems.push('Ödəniş: ' + azError(e3))
      }
      nav(`/purchases/${p.id}`, { state: { saved: true, problems } })
    } catch (err) {
      setError(azError(err))
      setBusy(false)
    }
  }

  const activeProjects = projects.filter((p) => p.status !== 'Completed')

  if (draftId && step !== 'confirm') return <p className="muted">Yüklənir…</p>

  const transportCard = (
        <div className="card transport">
          <h2 style={{ marginTop: 0 }}><Truck size={18} /> Nəqliyyat</h2>
          <p className="muted" style={{ marginTop: 0 }}>Bu malların daşınmasına nə qədər pul xərcləndi?</p>
          <div className="row" style={{ alignItems: 'center' }}>
            <div className="field" style={{ maxWidth: 220 }}>
              <input type="number" step="any" inputMode="decimal" placeholder="Məbləğ, AZN" disabled={transportOwn}
                value={transportOwn ? '' : transportAmount} onChange={(e) => setTransportAmount(e.target.value)} />
            </div>
            <label className="check"><input type="checkbox" checked={transportOwn} onChange={(e) => setTransportOwn(e.target.checked)} /> Öz işçilərimiz öz maşını ilə daşıyıb</label>
          </div>
        </div>
  )

  if (step === 'upload') return (
    <div>
      <h1>Yeni alış</h1>
      <div className="card">
        <div className="field"><label>Layihə</label>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Layihə seçin…</option>
            {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
          <div className="muted">Bütün mallar üçün istifadə olunur və malları layihə büdcəsi ilə tutuşdurmağa kömək edir. Sonra hər mal üçün ayrıca dəyişə bilərsiniz.</div>
        </div>
        {error && <div className="error">{error}</div>}
        <div style={{ marginBottom: 12 }}>{transportCard}</div>
        <h2 style={{ marginTop: 6 }}>🤖 Sənədi yükləyin, Claude oxusun</h2>
        <p className="muted" style={{ marginTop: 0 }}>Heç nə doldurmağa ehtiyac yoxdur. Claude sənədi sabah səhər saat 07:00-da oxuyur, sonra siz və ya başqası "Təsdiq gözləyənlər" səhifəsində yoxlayıb təsdiqləyir.</p>
        <label className="upload-drop">
          <strong>📷 Fakturanın şəklini çəkin</strong>
          <span className="muted">{busy ? 'Göndərilir…' : 'Şəkil serverə yüklənir və Claude-a göndərilir.'}</span>
          <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} disabled={busy}
            onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) setPicked({ files: f, mode: 'claude' }) }} />
        </label>
        <label className="upload-drop" style={{ marginTop: 10 }}>
          <strong>📄 Şəkil və ya PDF seçin</strong>
          <span className="muted">Telefonunuzdan və ya kompüterinizdən. Bir neçə səhifə seçə bilərsiniz.</span>
          <input type="file" accept="image/*,application/pdf" multiple style={{ display: 'none' }} disabled={busy}
            onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) setPicked({ files: f, mode: 'claude' }) }} />
        </label>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>⚡ Dərhal özüm doldurum</h2>
        <p className="muted" style={{ marginTop: 0 }}>App sənədi telefonda dərhal oxumağa çalışır (daha az dəqiqdir), siz yoxlayıb yadda saxlayırsınız.</p>
        <label className="btn secondary" style={{ display: 'inline-block', marginBottom: 8 }}>Şəkil və ya PDF seçin
          <input type="file" accept="image/*,application/pdf" multiple style={{ display: 'none' }}
            onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) setPicked({ files: f, mode: 'self' }) }} />
        </label>
        <p style={{ textAlign: 'center' }}><a href="#" onClick={(e) => { e.preventDefault(); enterByHand() }}>Sənəd yoxdur? Əl ilə daxil edin</a></p>
      </div>
      {picked && (
        <UploadPreview files={picked.files} busy={busy} onCancel={() => setPicked(null)}
          onConfirm={(f) => { const mode = picked.mode; setPicked(null); if (mode === 'claude') sendToClaude(f); else startReading(f) }}>
          {picked.mode === 'claude' && (
            <div className="field" style={{ marginTop: 10 }}><label>Claude üçün qeyd (istəyə görə)</label>
              <textarea rows={2} value={claudeNote} onChange={(e) => setClaudeNote(e.target.value)}
                placeholder="Məs.: sonuncu sətir əl ilə yazılıb, qiyməti 12.50-dir; təchizatçı Euroclima-dır" />
            </div>
          )}
        </UploadPreview>
      )}
    </div>
  )

  if (step === 'reading') return (
    <div>
      <h1>Yeni alış</h1>
      <div className="card">
        <strong>Oxunur: {files.map((f) => f.name).join(', ')}</strong>
        <div className="progress"><div style={{ width: `${progress.pct}%` }} /></div>
        <div className="muted">{progress.msg} İlk dəfə oxuyucu yükləndiyi üçün bir az uzun çəkir (təxminən 15 MB, sonra telefonda saxlanılır).</div>
      </div>
    </div>
  )

  const firstName = files[0]?.name ?? draftDocs[0]?.file_name ?? ''
  const isPdf = (files[0] && files[0].type === 'application/pdf') || /\.pdf$/i.test(firstName)
  const shownUrl = files.length ? previewUrl : draftDocs[0]?.url ?? ''
  const docCount = files.length + draftDocs.length
  const docSide = docCount > 0 && (
    <div className="doc-side card">
      <strong>Sənəd</strong>
      {isPdf
        ? <object data={shownUrl} type="application/pdf" className="doc-preview" style={{ width: '100%', height: '70vh' }}><a href={shownUrl} target="_blank" rel="noreferrer">PDF-i aç</a></object>
        : <a href={shownUrl} target="_blank" rel="noreferrer"><img src={shownUrl} className="doc-preview" alt="Yüklənmiş sənəd" /></a>}
      {draftDocs.slice(files.length ? 0 : 1).map((d) => <div key={d.id}><a href={d.url} target="_blank" rel="noreferrer">📄 {d.file_name}</a></div>)}
      {files.length > 1 && <div className="muted">+ {files.length - 1} fayl daha</div>}
    </div>
  )
  const supplierHint = parsed && !supplierId

  return (
    <div className="confirm-grid">
    {docSide}
    <form onSubmit={save} style={{ minWidth: 0 }}>
      <h1>{parsed || draftId ? 'Yoxlayın və təsdiqləyin' : 'Yeni alış'}{draftNo ? ` · ${draftNo}` : ''}</h1>
      {draftId && draftInfo && (
        <div className="info">
          {draftInfo.error ? <>Claude bu sənədi oxuya bilmədi ({draftInfo.error}). Zəhmət olmasa məlumatları əl ilə doldurun.</>
            : lines.some((l) => l.description) ? <>Bu məlumatları <strong>Claude</strong> sənəddən oxuyub. Sənədlə tutuşdurun, lazım olsa düzəldin və təsdiqləyin. <span style={{ background: 'var(--amber-bg2)', padding: '0 4px' }}>Sarı</span> sahələrdə Claude əmin deyil.</>
            : <>Claude hələ bu sənədi oxumayıb. Gözləmədən özünüz doldura bilərsiniz.</>}
          {ownNote && <div style={{ marginTop: 6 }}>Yükləyənin Claude üçün qeydi: {ownNote}</div>}
          {draftInfo.notes && <div style={{ marginTop: 6 }}>Claude-un qeydi: {draftInfo.notes}</div>}
          {draftInfo.paidHint && <div style={{ marginTop: 6 }}>Ödənişlə bağlı sənəddə: {draftInfo.paidHint}</div>}
          {draftInfo.total != null && (
            <div style={{ marginTop: 6 }}>
              Sənəddəki cəm: <strong>{azn(draftInfo.total)} {currency}</strong> · aşağıdakı malların cəmi: <strong>{azn(docSum(totals.gross))} {currency}</strong>
              {Math.abs(draftInfo.total - docSum(totals.gross)) <= 0.05 ? ' ✓' : Math.abs(draftInfo.total - docSum(totals.net)) <= 0.05 ? ' (ƏDV-siz cəmlə üst-üstə düşür: ƏDV ayarını yoxlayın)' : ' (fərqlidir: yoxlayın)'}
            </div>
          )}
        </div>
      )}
      {error && <div className="error">{error}</div>}
      {parsed && (
        <div className="info">
          {parsed.lines.length
            ? <><strong>{parsed.lines.length} mal</strong> tapıldı. <span style={{ background: 'var(--amber-bg2)', padding: '0 4px' }}>Sarı</span> sahələr avtomatik oxunub: onları sənədlə tutuşdurun. Sahəni dəyişəndə və ya ✓ Yoxlanıldı basanda sarı rəng itir.</>
            : <>Mal sətirləri oxuna bilmədi. Zəhmət olmasa malları aşağıda yazın.</>}
          {parsed.method === 'ocr' && <> Şəkildən oxuyanda rəqəmlər səhv oxuna bilər, ona görə hər qiyməti yoxlayın.</>}
          {parsed.docTotal != null && (
            <div style={{ marginTop: 6 }}>
              Sənəddəki cəm: <strong>{azn(parsed.docTotal)} {currency}</strong> · aşağıdakı malların cəmi: <strong>{azn(docSum(totals.gross))} {currency}</strong>
              {Math.abs(parsed.docTotal - docSum(totals.gross)) <= 0.05 ? ' ✓' : Math.abs(parsed.docTotal - docSum(totals.net)) <= 0.05 ? ' (ƏDV-siz cəmlə üst-üstə düşür: ƏDV ayarını yoxlayın)' : ' (fərqlidir: hansısa mal əskik ola və ya səhv oxuna bilər)'}
            </div>
          )}
        </div>
      )}
      <div className="card">
        <div className="row">
          <div className={check.date ? 'field uncertain' : 'field'}><label>Tarix</label><input type="date" value={date} onChange={(e) => { setDate(e.target.value); unflag('date') }} required /></div>
          <div className={check.docNo ? 'field uncertain' : 'field'}><label>Faktura / qəbz nömrəsi</label><input value={docNo} onChange={(e) => { setDocNo(e.target.value); unflag('docNo') }} /></div>
        </div>
        <div className="row">
          <div className="field" style={{ flex: '0 0 130px' }}><label>Valyuta</label>
            <select value={currency} onChange={(e) => setCurrency(e.target.value as 'AZN' | 'USD' | 'EUR')}>
              <option value="AZN">AZN ₼</option><option value="USD">USD $</option><option value="EUR">EUR €</option>
            </select>
          </div>
          {currency !== 'AZN' && <div className="field"><label>Kurs: 1 {currency} = ? AZN</label>
            <input type="number" step="any" min="0" inputMode="decimal" value={fxRate} onChange={(e) => { setFxRate(e.target.value); setFxNote('Əl ilə yazılıb') }} required />
            {fxNote && <div className="muted">{fxNote}</div>}
          </div>}
        </div>
        {currency !== 'AZN' && <div className="muted" style={{ marginBottom: 8 }}>Malların qiymətlərini sənəddəki kimi {currency} ilə yazın. Hesablarda və büdcə yoxlamasında AZN-ə çevrilir.</div>}
        <div className={check.supplier ? 'field uncertain' : 'field'}><label>Təchizatçı</label><SupplierPicker value={supplierId} onChange={(id) => { setSupplierId(id); unflag('supplier') }} required />
          {draftId && !supplierId && draftInfo?.supplierName && <div className="muted">Claude təchizatçını belə oxudu: <strong>{draftInfo.supplierName}</strong>{draftInfo.vatNo ? ` (VÖEN ${draftInfo.vatNo})` : ''}. Siyahıda yoxdursa: <a href="#" onClick={(e) => { e.preventDefault(); addSupplierFromDraft() }}>bu adla əlavə et</a></div>}
          {supplierHint && <div className="muted">Təchizatçı tanınmadı{parsed.vatNo ? ` (VÖEN ${parsed.vatNo})` : ''}. Sənədin yuxarısı: “{parsed.headLines.slice(0, 3).join(' · ')}”. Siyahıdan seçin və ya + Yeni basın.</div>}
        </div>
        <div className="field">
          <label>{files.length ? 'Daha çox səhifə və ya şəkil əlavə et' : 'Qəbzin / fakturanın şəkli və ya PDF-i'}</label>
          <input type="file" accept="image/*,application/pdf" multiple
            onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])])} />
          {files.length > 0 && <div className="muted">{files.map((f) => f.name).join(', ')} <a href="#" onClick={(e) => { e.preventDefault(); setFiles([]) }}>sil</a></div>}
        </div>
        <div className={check.vat ? 'field uncertain' : 'field'} style={{ maxWidth: 260 }}><label>Bu sənəddəki qiymətlər</label>
          <select value={defaultVat} onChange={(e) => { const v = e.target.value as VatMode; setDefaultVat(v); unflag('vat'); setLines(lines.map((l) => ({ ...l, vat_mode: v }))) }}>
            {VAT_MODES.map((m) => <option key={m} value={m}>{az(m)}</option>)}
          </select>
        </div>
        <div className="field" style={{ maxWidth: 260 }}><label>Xərc növü</label>
          <select value={docType} onChange={(e) => { const v = e.target.value; setDocType(v); setLines(lines.map((l) => ({ ...l, category: v }))) }}>
            <option value="Materials">Material</option><option value="Labour">İşçilik</option><option value="Transport">Nəqliyyat</option><option value="Other">Digər</option>
          </select>
          <div className="muted">Bütün mallara tətbiq olunur. Ayrıca nəqliyyat fakturasıdırsa "Nəqliyyat" seçin.</div>
        </div>
      </div>

      {lines.map((l, i) => (
        <LineEditor key={i} line={l} index={i} priceFactor={discFactor * rate} currency={currency}
          onChange={(nl) => setLines(lines.map((x, j) => (j === i ? nl : x)))}
          onRemove={lines.length > 1 ? () => setLines(lines.filter((_, j) => j !== i)) : undefined} />
      ))}
      <button type="button" className="secondary" onClick={addLine}>+ Mal əlavə et</button>

      {docType !== 'Transport' && transportCard}

      <div className="card" style={{ marginTop: 14 }}>
        {discFactor !== 1 && <div className="muted">Endirimsiz cəm: {azn(round2(goodsGross + (transportLine ? lineCalc(transportLine, null).gross : 0)))} AZN · endirim −{azn(disc)} AZN</div>}
        {currency !== 'AZN' && rate > 0 && <div className="muted">Sənəddə: {azn(round2((totals.gross - (transportLine ? lineCalc(transportLine, null).gross : 0)) / rate))} {currency} · kurs {rate}{transportLine ? ' (nəqliyyat AZN ilə)' : ''}</div>}
        <div><strong>Cəmi: {azn(totals.gross)} AZN</strong> <span className="muted">(ƏDV-siz {azn(totals.net)}, ƏDV {azn(totals.vat)})</span></div>
        <div className="field discount-field"><label>Endirim ({currency}, sənəddəki kimi)</label>
          <input type="number" step="any" min="0" inputMode="decimal" placeholder="0.00" value={discount} onChange={(e) => setDiscount(e.target.value)} />
          {discFactor !== 1 && <div className="muted">Endirim malların qiymətlərinə nisbətən bölünür, büdcə yoxlaması ödənilən qiymətlə aparılır.</div>}
        </div>
        {totals.over > 0 && <div className="warn">{totals.over} mal büdcə qiymətindən bahadır.</div>}
        <h2>Necə ödənilib?</h2>
        <div className="row">
          <div className="field"><select value={paidHow} onChange={(e) => setPaidHow(e.target.value as PaidHow)}>
            <option value="unpaid">Hələ ödənilməyib (təchizatçıya borcluyuq)</option>
            <option value="Cash">Şirkətin nağd pulu</option>
            <option value="Bank transfer">Bank köçürməsi</option>
            <option value="Employee own money">İşçinin öz pulu (geri qaytarılacaq)</option>
            <option value="Deposit">Nağd depozit (bank köçürməsindən sonra qaytarılır)</option>
          </select></div>
          {paidHow !== 'unpaid' && <div className="field"><input type="number" step="any" inputMode="decimal" placeholder={`Məbləğ (standart ${azn(totals.gross)})`} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>}
          {paidHow === 'Employee own money' && <div className="field"><select value={payer} onChange={(e) => setPayer(e.target.value)} required>
            <option value="">Kim ödəyib?</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>}
        </div>
        <div className="field"><label>Qeyd</label><textarea value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <button disabled={busy} className="big-btn" style={{ width: '100%' }}>{busy ? 'Yadda saxlanılır…' : draftId ? 'Təsdiqlə' : 'Təsdiqlə və alışı yadda saxla'}</button>
        {!draftId && <button type="button" disabled={busy} className="secondary" style={{ width: '100%', marginTop: 8 }} onClick={cancelEntry}>Ləğv et</button>}
      </div>
    </form>
    </div>
  )
}
