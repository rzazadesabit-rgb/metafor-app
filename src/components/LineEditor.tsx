import { useData } from '../lib/data'
import { CATEGORIES, VAT_MODES, type VatMode } from '../lib/types'
import { budgetStatus, lineTotals } from '../lib/vat'
import { azn, pct } from '../lib/format'
import { az } from '../lib/labels'

export interface LineDraft {
  project_id: string
  budget_item_id: string
  description: string
  brand: string
  category: string
  unit: string
  quantity: string
  doc_unit_price: string
  vat_mode: VatMode
  vat_rate: string // percent, e.g. "18"
  check?: Partial<Record<'description' | 'unit' | 'quantity' | 'doc_unit_price' | 'budget_item_id', true>> // read from a document: please check
}

export const emptyLine = (project_id = '', vat_mode: VatMode = 'Excluded'): LineDraft => ({
  project_id, budget_item_id: '', description: '', brand: '', category: 'Materials', unit: 'ədəd',
  quantity: '', doc_unit_price: '', vat_mode, vat_rate: '18',
})

export function lineCalc(l: LineDraft, budgetPrice: number | null | undefined) {
  const qty = Number(l.quantity) || 0
  const price = Number(l.doc_unit_price) || 0
  const t = lineTotals(qty, price, l.vat_mode, (Number(l.vat_rate) || 0) / 100)
  const status = budgetStatus(t.netUnit, budgetPrice, qty)
  const diff = budgetPrice ? t.netUnit / budgetPrice - 1 : null
  return { ...t, status, diff }
}

export default function LineEditor({ line, index, onChange, onRemove }: {
  line: LineDraft; index: number; onChange: (l: LineDraft) => void; onRemove?: () => void
}) {
  const { projects, budget } = useData()
  const items = budget.filter((b) => b.project_id === line.project_id)
  const bi = budget.find((b) => b.id === line.budget_item_id)
  const c = lineCalc(line, bi?.unit_price)
  const set = (patch: Partial<LineDraft>) => {
    // editing a field means the person has checked it
    const check = { ...line.check }
    for (const k of Object.keys(patch)) delete check[k as keyof typeof check]
    onChange({ ...line, ...patch, check })
  }
  const ck = (k: keyof NonNullable<LineDraft['check']>) => (line.check?.[k] ? 'field uncertain' : 'field')
  const filled = Number(line.quantity) && Number(line.doc_unit_price)

  return (
    <div className={`line-card ${filled && c.status === 'Over budget' ? 'over' : ''}`}>
      <div className="actions" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <strong>Mal {index + 1}</strong>
        <span className="actions">
          {line.check && Object.keys(line.check).length > 0 && <button type="button" className="small secondary" onClick={() => onChange({ ...line, check: {} })}>✓ Yoxlanıldı</button>}
          {onRemove && <button type="button" className="small secondary" onClick={onRemove}>Sil</button>}
        </span>
      </div>
      <div className="row">
        <div className="field"><label>Layihə</label>
          <select value={line.project_id} required onChange={(e) => set({ project_id: e.target.value, budget_item_id: '' })}>
            <option value="">Layihə seçin…</option>
            {projects.filter((p) => p.status !== 'Completed' || p.id === line.project_id).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
        </div>
        <div className={ck('budget_item_id')}><label>Büdcə maddəsi</label>
          <select value={line.budget_item_id} onChange={(e) => {
            const b = budget.find((x) => x.id === e.target.value)
            set(b ? { budget_item_id: b.id, description: b.description, unit: b.unit } : { budget_item_id: '' })
          }}>
            <option value="">— Büdcədə yoxdur —</option>
            {items.map((b) => <option key={b.id} value={b.id}>{b.item_code} · {b.description}</option>)}
          </select>
        </div>
      </div>
      <div className="row">
        <div className={ck('description')} style={{ flexGrow: 2 }}><label>Malın adı</label><input value={line.description} required onChange={(e) => set({ description: e.target.value })} /></div>
        <div className="field"><label>Marka</label><input value={line.brand} onChange={(e) => set({ brand: e.target.value })} /></div>
        <div className="field"><label>Kateqoriya</label>
          <select value={line.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{az(c)}</option>)}</select>
        </div>
      </div>
      <div className="row">
        <div className={ck('quantity')}><label>Miqdar (qaytarma üçün mənfi)</label><input type="number" step="any" inputMode="decimal" value={line.quantity} required onChange={(e) => set({ quantity: e.target.value })} /></div>
        <div className={ck('unit')}><label>Ölçü vahidi</label><input value={line.unit} required onChange={(e) => set({ unit: e.target.value })} /></div>
        <div className={ck('doc_unit_price')}><label>Sənəddəki vahid qiymət (AZN)</label><input type="number" step="any" min="0" inputMode="decimal" value={line.doc_unit_price} required onChange={(e) => set({ doc_unit_price: e.target.value })} /></div>
        <div className="field"><label>ƏDV</label>
          <select value={line.vat_mode} onChange={(e) => set({ vat_mode: e.target.value as VatMode })}>{VAT_MODES.map((m) => <option key={m} value={m}>{az(m)}</option>)}</select>
        </div>
        {line.vat_mode !== 'No VAT' && <div className="field" style={{ flexBasis: 80, flexGrow: 0 }}><label>ƏDV %</label><input type="number" step="any" value={line.vat_rate} onChange={(e) => set({ vat_rate: e.target.value })} /></div>}
      </div>
      {filled ? (
        <div className="muted">
          ƏDV-siz {azn(c.netUnit)} / {az(line.unit)} · ƏDV-siz cəm {azn(c.netTotal)} · ƏDV {azn(c.vat)} · <strong>Cəmi {azn(c.gross)} AZN</strong>
          {' · '}
          {c.status === 'Not in budget' && <span className="pill notin">Büdcədə yoxdur</span>}
          {c.status === 'Return' && <span className="pill grey">Qaytarma (xərci və təchizatçı borcunu azaldır)</span>}
          {c.status === 'OK' && <span className="pill ok">Büdcə daxilində ({azn(bi?.unit_price)})</span>}
          {c.status === 'Over budget' && (
            <div className="warn">Qiymət büdcədən bahadır: {azn(c.netUnit)}, büdcə {azn(bi?.unit_price)} AZN/{az(line.unit)} ({pct(c.diff)}, bu sətirdə +{azn((c.netUnit - (bi?.unit_price ?? 0)) * (Number(line.quantity) || 0))} AZN)</div>
          )}
        </div>
      ) : null}
    </div>
  )
}

export function draftToRow(l: LineDraft) {
  return {
    project_id: l.project_id,
    budget_item_id: l.budget_item_id || null,
    description: l.description.trim(),
    brand: l.brand.trim() || null,
    category: l.category,
    unit: l.unit.trim() || 'ədəd',
    quantity: Number(l.quantity),
    doc_unit_price: Number(l.doc_unit_price),
    vat_mode: l.vat_mode,
    vat_rate: (Number(l.vat_rate) || 0) / 100,
  }
}
