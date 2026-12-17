import { azn } from '../lib/format'

export type CostRow = { Materials: number; Labour: number; Transport: number; Other: number }
const PARTS: { key: keyof CostRow; label: string; cls: string }[] = [
  { key: 'Materials', label: 'Material', cls: 'c-mat' },
  { key: 'Labour', label: 'İşçilik', cls: 'c-lab' },
  { key: 'Transport', label: 'Nəqliyyat', cls: 'c-tra' },
  { key: 'Other', label: 'Digər', cls: 'c-oth' },
]

// Material / labour / transport split, as figures with a single proportion bar. Amounts are without VAT.
export default function CostSplit({ costs }: { costs: CostRow }) {
  const total = PARTS.reduce((a, p) => a + (costs[p.key] || 0), 0)
  const shown = PARTS.filter((p) => p.key !== 'Other' || costs.Other > 0)
  return (
    <div className="cost-split">
      <div className="cost-bar" role="img" aria-label={shown.map((p) => `${p.label} ${azn(costs[p.key])} AZN`).join(', ')}>
        {total > 0 && shown.map((p) => costs[p.key] > 0 && <div key={p.key} className={p.cls} style={{ width: `${(costs[p.key] / total) * 100}%` }} />)}
      </div>
      <div className="cost-figs">
        {shown.map((p) => (
          <div key={p.key}>
            <div className="k"><i className={p.cls} />{p.label}</div>
            <div className="v">{azn(costs[p.key])}<small> AZN</small></div>
            <div className="muted">{total > 0 ? `${Math.round((costs[p.key] / total) * 100)}%` : '—'}</div>
          </div>
        ))}
        <div className="total"><div className="k">Cəmi (ƏDV-siz)</div><div className="v">{azn(total)}<small> AZN</small></div></div>
      </div>
    </div>
  )
}
