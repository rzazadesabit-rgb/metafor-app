import { useState } from 'react'
import { getTheme, setTheme, type Theme } from '../lib/theme'

const OPTIONS: { v: Theme; label: string }[] = [
  { v: 'light', label: 'Açıq (gündüz)' },
  { v: 'dark', label: 'Tünd (gecə)' },
  { v: 'system', label: 'Telefonun ayarı kimi' },
]

export default function ThemeToggle() {
  const [t, setT] = useState<Theme>(getTheme)
  return (
    <div>
      <div className="year-tabs" role="radiogroup" aria-label="Görünüş">
        {OPTIONS.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={t === o.v} className={t === o.v ? 'on' : ''}
            onClick={() => { setTheme(o.v); setT(o.v) }}>{o.label}</button>
        ))}
      </div>
      <p className="muted" style={{ margin: '8px 0 0', fontSize: '.85rem' }}>Seçim yalnız bu cihaza aiddir.</p>
    </div>
  )
}
