// Official AZN rates from the Central Bank of Azerbaijan (cbar.az), one XML file per day.
const cache = new Map()
const ddmmyyyy = (d) => `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`

function parse(xml) {
  const out = {}
  for (const m of xml.matchAll(/<Valute\s+Code="([A-Z]{3})"[^>]*>([\s\S]*?)<\/Valute>/g)) {
    const nominal = Number((m[2].match(/<Nominal>([^<]+)<\/Nominal>/) || [])[1]?.replace(',', '.')) || 1
    const value = Number((m[2].match(/<Value>([^<]+)<\/Value>/) || [])[1]?.replace(',', '.'))
    if (value > 0) out[m[1]] = value / nominal
  }
  return out
}

/** AZN per 1 unit of USD and EUR on the given date (or the last published day before it). */
export async function rates(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`)
  if (isNaN(d)) throw Object.assign(new Error('bad date'), { status: 400 })
  for (let i = 0; i < 7; i++) {
    const day = new Date(d.getTime() - i * 864e5)
    const key = ddmmyyyy(day)
    if (!cache.has(key)) {
      const r = await fetch(`https://www.cbar.az/currencies/${key}.xml`, { signal: AbortSignal.timeout(8000) }).catch(() => null)
      const all = r?.ok ? parse(await r.text()) : {}
      if (all.USD && all.EUR) cache.set(key, { USD: all.USD, EUR: all.EUR, date: day.toISOString().slice(0, 10) })
      else if (r?.ok) cache.set(key, null) // no rates published that day
      else continue // network problem: don't remember it, try the day before
    }
    const hit = cache.get(key)
    if (hit) return hit
  }
  throw Object.assign(new Error('Mərkəzi Bankın kursu tapılmadı. Kursu əl ilə yazın.'), { status: 502 })
}
