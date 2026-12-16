// BOQ (bill of quantities) reader: finds the header row by keywords and keeps the priced leaf rows.
import type { SheetGrids } from './excel'

export interface BoqRow {
  include: boolean
  item_code: string
  description: string
  unit: string
  quantity: number
  material_price: number | null
  labour_price: number | null
  unit_total: number | null
  brand: string | null
  section: string | null
}

const norm = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  if (typeof v === 'number') return isFinite(v) ? v : null
  const s = String(v).replace(/\s/g, '').replace(',', '.')
  const n = Number(s)
  return s && isFinite(n) ? n : null
}

type Cols = { code: number; desc: number; unit: number; qty: number; mat: number; lab: number; price: number; brand: number }

function findHeader(g: unknown[][]): { row: number; cols: Cols } | null {
  for (let r = 0; r < Math.min(g.length, 30); r++) {
    const cells = (g[r] ?? []).map((v) => norm(v).toLowerCase())
    const idx = (test: (s: string) => boolean) => cells.findIndex((s) => s && test(s))
    const desc = idx((s) => /descr|activity|təsvir|adı|ad$|name|item/.test(s) && !/brand/.test(s))
    const unit = idx((s) => /^(unit|vahid|ölçü|olcu)\b/.test(s) && !/price|qiym/.test(s))
    const qty = idx((s) => /quant|qty|miqdar|say/.test(s))
    if (desc < 0 || unit < 0 || qty < 0) continue
    return {
      row: r,
      cols: {
        code: idx((s) => /boq|^no\b|^kod|code|^№|poz/.test(s)),
        desc, unit, qty,
        mat: idx((s) => /(material|mater).*(price|qiym)/.test(s)),
        lab: idx((s) => /(labou?r|işçi|isci|əmək).*(price|qiym)/.test(s)),
        price: idx((s) => /(unit price|vahid qiym)/.test(s) && !/material|labou?r|işçi|total|cəm/.test(s)),
        brand: idx((s) => /brand|marka|istehsal/.test(s)),
      },
    }
  }
  return null
}

export function parseBoq(wb: SheetGrids): { rows: BoqRow[]; sheet: string } | null {
  let best: { rows: BoqRow[]; sheet: string } | null = null
  for (const [sheet, g] of Object.entries(wb)) {
    const h = findHeader(g)
    if (!h) continue
    const c = h.cols
    const rows: BoqRow[] = []
    let section: string | null = null
    let n = 0
    for (let r = h.row + 1; r < g.length; r++) {
      const row = g[r] ?? []
      const desc = norm(row[c.desc])
      const unit = norm(row[c.unit])
      const qty = num(row[c.qty])
      if (!desc) continue
      if (!unit || qty == null) { section = desc; continue }
      n++
      const mat = c.mat >= 0 ? num(row[c.mat]) : null
      const lab = c.lab >= 0 ? num(row[c.lab]) : null
      const tot = c.price >= 0 ? num(row[c.price]) : null
      rows.push({
        include: qty > 0,
        item_code: (c.code >= 0 ? norm(row[c.code]) : '') || `S-${String(n).padStart(3, '0')}`,
        description: desc,
        unit,
        quantity: qty,
        material_price: mat,
        labour_price: lab,
        unit_total: tot ?? (mat != null || lab != null ? (mat ?? 0) + (lab ?? 0) : null),
        brand: c.brand >= 0 ? norm(row[c.brand]) || null : null,
        section,
      })
    }
    if (rows.length && (!best || rows.length > best.rows.length)) best = { rows, sheet }
  }
  if (best) {
    // Codes must be unique per project
    const seen = new Map<string, number>()
    for (const r of best.rows) {
      const k = seen.get(r.item_code) ?? 0
      seen.set(r.item_code, k + 1)
      if (k) r.item_code = `${r.item_code}-${k + 1}`
    }
  }
  return best
}

export type PriceMode = 'material' | 'total'
export function budgetPrice(r: BoqRow, mode: PriceMode): number {
  if (mode === 'material' && r.material_price != null && r.material_price > 0) return r.material_price
  return r.unit_total ?? r.material_price ?? 0
}
