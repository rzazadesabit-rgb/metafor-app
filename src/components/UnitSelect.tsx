import { UNITS, normUnit } from '../lib/units'
import { az } from '../lib/labels'

/** Unit drop-down. A value not in the list (e.g. from an old record) is still shown and kept. */
export default function UnitSelect({ value, onChange, required }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  const v = value ? normUnit(value) : ''
  const known = (UNITS as readonly string[]).includes(v)
  return (
    <select value={v} required={required} onChange={(e) => onChange(e.target.value)}>
      {!v && <option value="">—</option>}
      {!known && v && <option value={v}>{az(v)}</option>}
      {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
    </select>
  )
}
