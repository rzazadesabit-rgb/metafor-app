// Turns the text of an invoice / receipt / quote into suggested purchase fields.
// Free and on-device: works on a PDF text layer or on OCR text from a photo.
// Every value it returns is a suggestion; `sure` says how much to trust it.

export interface ParsedLine {
  description: string
  unit: string
  quantity: number
  unitPrice: number
  total: number
  sure: boolean // false when numbers had to be repaired or the description was stitched together
}

export interface ParsedDoc {
  docNo: string | null
  date: string | null // yyyy-mm-dd
  vatNo: string | null
  vatMode: 'Included' | 'Excluded' | 'No VAT' | null
  docTotal: number | null
  lines: ParsedLine[]
  headLines: string[] // first lines of the document, to help pick the supplier
}

const UNITS: [RegExp, string][] = [
  [/^(m|mt|metr|metre|meter|mer|mew|men|pm)\.?$/i, 'm'],
  [/^(ədəd|ədə|əd|ed|eded|adet|ad|ədod|pcs|pc|ədd|əd\.)\.?$/i, 'ədəd'],
  [/^(kq|kg)\.?$/i, 'kg'],
  [/^(m2|m²|kv\.?m)\.?$/i, 'm2'],
  [/^(m3|m³)\.?$/i, 'm3'],
  [/^(l|lt|litr)\.?$/i, 'l'],
  [/^(dəst|dest|set|komplekt|kompl)\.?$/i, 'dəst'],
  [/^(top|rulon|paket|qutu|kisə|kisa)\.?$/i, 'paket'],
]
export function normUnit(tok: string): string | null {
  const t = tok.replace(/[|[\]()]/g, '').trim()
  for (const [re, u] of UNITS) if (re.test(t)) return u
  return null
}

interface NumTok { value: number; alts: number[]; start: number; end: number }

// "1.950,00" "1,98" "11.120,00" "700.00" "70000" "4" "13 121,60"
function parseNum(s: string): { value: number; alts: number[] } | null {
  const t = s.replace(/[₼]/g, '')
  if (!/\d/.test(t)) return null
  let v: number
  const hasDot = t.includes('.'), hasComma = t.includes(',')
  if (hasDot && hasComma) {
    const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ','
    const th = dec === '.' ? ',' : '.'
    v = Number(t.split(th).join('').replace(dec, '.'))
  } else if (hasComma) {
    const parts = t.split(',')
    v = parts.length === 2 ? Number(parts[0] + '.' + parts[1]) : Number(parts.slice(0, -1).join('') + '.' + parts[parts.length - 1])
  } else if (hasDot) {
    const parts = t.split('.')
    v = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0] !== '0')
      ? Number(parts.join('')) : Number(t)
  } else v = Number(t)
  if (!Number.isFinite(v)) return null
  // OCR often drops the decimal comma: "70000" really is "700,00"
  const alts = !hasDot && !hasComma && t.length >= 3 ? [v / 100, v / 10] : []
  return { value: v, alts }
}

function numbersIn(line: string): NumTok[] {
  const out: NumTok[] = []
  const re = /\d+(?:[.,]\d+)*/g
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    // a number glued to letters (e.g. "3x25", "VKPF4E", "088X0878") is part of the name
    const before = line[m.index - 1] ?? ' ', after = line[m.index + m[0].length] ?? ' '
    if (/[A-Za-zƏəÖöÜüĞğÇçŞşİı*×x/\-]/.test(before) || /[A-Za-zƏəÖöÜüĞğÇçŞşİı*×x/\-]/.test(after)) continue
    const p = parseNum(m[0])
    if (p) out.push({ ...p, start: m.index, end: m.index + m[0].length })
  }
  return out
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.02, Math.abs(b) * 0.01)

function findTriple(nums: NumTok[]): { q: number; p: number; t: number; i: number; repaired: boolean } | null {
  // look from the end of the line: ... qty price total
  for (let i = nums.length - 3; i >= 0; i--) {
    const [a, b, c] = [nums[i], nums[i + 1], nums[i + 2]]
    const last = i + 2 >= nums.length - 1 // total is the last (or one before last) number on the line
    for (const q of [a.value, ...a.alts]) for (const p of [b.value, ...b.alts]) for (const t of [c.value, ...c.alts]) {
      if (q === 0 || p === 0) continue
      const repaired = q !== a.value || p !== b.value || t !== c.value
      if (repaired && !last) continue
      if (close(q * p, t)) return { q, p, t, i, repaired }
    }
  }
  // "... 380,00 380,00": quantity missing on the line, price equals total, so quantity is 1
  const n = nums.length
  if (n >= 2) {
    const [b, c] = [nums[n - 2], nums[n - 1]]
    for (const p of [b.value, ...b.alts]) if (p > 0 && close(p, c.value)) return { q: 1, p, t: c.value, i: n - 2, repaired: true }
  }
  return null
}

const HEADER_RE = /(miqdar|qiym[əe]t|m[əe]bl[əe]ğ|c[əe]mi|ölç|vahid|məhsul|malın|adı|quantity|price|amount)/i
const TOTAL_RE = /(yekun|c[əe]mi|toplam|total|ümumi|umumi|cami|yekum|hesab)/i
const STOP_RE = /(yekun|toplam|total|ə\.?d\.?v|ədv|vergi|imza|möhür|təhvil|qeyd|şərt)/i

// phone / fax / address lines are never purchase items
const CONTACT_RE = /\b(tel|fax|faks|mob|telefon|e-?mail)\b|\+\s?994/i

export function parseDocument(text: string): ParsedDoc {
  const raw = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const all = raw.join('\n')

  // document number
  let docNo: string | null = null
  const noPatterns = [
    /(?:qaim[əe]|faktura|invoice|s[əe]n[əe]d|hesab|çek|cek|q[əe]bz)[^\n№#\d]{0,20}(?:№|no\.?|#|N)\s*:?\s*([A-Z0-9][A-Z0-9\-/ ]{0,18}\d)/i,
    /(?:№|No\.|#)\s*:?\s*([A-Z0-9][A-Z0-9\-/]{0,18}\d)/,
    /\b([A-Z]{1,4}-\d{4,})\b/,
  ]
  for (const re of noPatterns) { const m = all.match(re); if (m) { docNo = m[1].trim(); break } }

  // date dd.mm.yyyy (also , / - and two-digit years)
  let date: string | null = null
  const dm = all.match(/\b(\d{1,2})[.,/-](\d{1,2})[.,/-](\d{4}|\d{2})\b/) ?? all.match(/\b(\d{1,2}) (\d{1,2}) (20\d{2})\b/)
  if (dm) {
    const d = +dm[1], mo = +dm[2]; let y = +dm[3]; if (y < 100) y += 2000
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 2000 && y <= 2100)
      date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }

  const vm = all.match(/V[ÖO]EN\s*:?\s*(\d{10})/i)
  const vatNo = vm ? vm[1] : null

  let vatMode: ParsedDoc['vatMode'] = null
  if (/(ə\.?d\.?v|ədv|edv|vat)[^\n]{0,15}(daxil|included)/i.test(all) || /(daxil)[^\n]{0,10}(ə\.?d\.?v|ədv)/i.test(all)) vatMode = 'Included'
  else if (/(ə\.?d\.?v|ədv|edv|vat)[^\n]{0,15}(xaric|excluded|olmadan)/i.test(all)) vatMode = 'Excluded'
  else if (/^(ə\.?d\.?v\.?|ədv|edv|vergil[əe]r)\b.*\d/im.test(all)) vatMode = 'Excluded' // a separate VAT line is added on top

  // largest number on the last "total" line (Yekun / Toplam usually closes the document)
  let docTotal: number | null = null
  for (const l of raw) if (TOTAL_RE.test(l)) {
    const ns = numbersIn(l).map((n) => n.value).filter((v) => v < 1e8)
    if (ns.length) docTotal = Math.max(...ns)
  }

  // item lines
  const lines: ParsedLine[] = []
  let pending: string[] = []
  let inTable = false
  for (const l of raw) {
    const nums = numbersIn(l)
    const tri = findTriple(nums)
    if (tri && !TOTAL_RE.test(l.slice(0, nums[tri.i].start)) && !CONTACT_RE.test(l)) {
      inTable = true
      let head = l.slice(0, nums[tri.i].start).replace(/[|[\]]/g, ' ').replace(/\s+/g, ' ').trim()
      head = head.replace(/^\d{1,3}[.)]?\s+/, '') // row number
      let unit = 'ədəd'; let unitFound = false
      const words = head.split(' ')
      for (let k = words.length - 1; k >= Math.max(0, words.length - 3); k--) {
        const u = normUnit(words[k])
        if (u) { unit = u; unitFound = true; words.splice(k, 1); break }
      }
      // unit written after the quantity ("4 Ədəd 1.950,00")
      if (!unitFound) {
        const mid = l.slice(nums[tri.i].end, nums[tri.i + 1].start).trim()
        const u = normUnit(mid); if (u) { unit = u; unitFound = true }
      }
      head = words.join(' ').replace(/^[\s\-–—:.,]+|[\s\-–—:.,]+$/g, '')
        .replace(/^[|!$İ][\s]?(?=\p{Lu})/u, '') // leftover of a table border before the first word
      const stitched = pending.length > 0
      const description = [...pending, head].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
      pending = []
      lines.push({
        description, unit, quantity: tri.q, unitPrice: tri.p, total: tri.t,
        sure: !tri.repaired && unitFound && !stitched && description.length >= 3,
      })
      continue
    }
    if (STOP_RE.test(l) && inTable) { pending = []; continue }
    if (HEADER_RE.test(l) && nums.length <= 1) { inTable = true; pending = []; continue }
    // text-only line inside the table: likely the first part of the next item's name
    if (inTable && /[A-Za-zƏəÖöÜüÇçŞşİı]{3}/.test(l.replace(/\b(AZN|manat|USD|EUR)\b/gi, ''))) {
      pending.push(l.replace(/^\d{1,3}[.)]?\s+/, ''))
      if (pending.length > 2) pending.shift()
    }
  }

  // no VAT wording: use the document total to tell whether VAT was added on top of the item prices
  if (!vatMode && docTotal && lines.length) {
    const sum = lines.reduce((a, l) => a + l.total, 0)
    if (close(sum, docTotal)) vatMode = 'Included'
    else if (close(sum * 1.18, docTotal)) vatMode = 'Excluded'
  }

  return { docNo, date, vatNo, vatMode, docTotal, lines, headLines: raw.slice(0, 8) }
}

// --- matching helpers -------------------------------------------------------

const fold = (s: string) => s.toLowerCase()
  .replace(/ə/g, 'e').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ğ/g, 'g').replace(/ç/g, 'c').replace(/ş/g, 's').replace(/[ıi̇]/g, 'i')
const tokens = (s: string) => new Set(fold(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !['mmc', 'llc', 'ltd', 'the', 'and'].includes(t)))

/** Share of b's tokens that appear in a (0..1). */
export function overlap(a: string, b: string): number {
  const A = tokens(a), B = tokens(b)
  if (!B.size) return 0
  let hit = 0
  for (const t of B) if (A.has(t)) hit++
  return hit / B.size
}

export function matchSupplier<T extends { id: string; name: string; vat_no: string | null }>(doc: ParsedDoc, text: string, suppliers: T[]): { id: string; sure: boolean } | null {
  if (doc.vatNo) { const s = suppliers.find((x) => x.vat_no?.replace(/\D/g, '') === doc.vatNo); if (s) return { id: s.id, sure: true } }
  let best: T | null = null, score = 0
  for (const s of suppliers) {
    const sc = overlap(text, s.name)
    if (sc > score) { score = sc; best = s }
  }
  return best && score >= 0.6 ? { id: best.id, sure: score === 1 } : null
}

export function matchBudget<T extends { id: string; description: string; item_code: string }>(desc: string, items: T[]): T | null {
  let best: T | null = null, score = 0
  for (const b of items) {
    const sc = Math.min(overlap(desc, b.description), overlap(b.description, desc) + 0.2)
    if (sc > score) { score = sc; best = b }
  }
  return score >= 0.6 ? best : null
}
