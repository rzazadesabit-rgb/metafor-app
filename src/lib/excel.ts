// Excel export/import helpers. exceljs is loaded on demand to keep the app small.
export async function exportRows(fileName: string, sheetName: string, columns: { header: string; key: string; width?: number; numFmt?: string }[], rows: Record<string, unknown>[]) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(sheetName)
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 16, style: c.numFmt ? { numFmt: c.numFmt } : {} }))
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } }
  rows.forEach((r) => ws.addRow(r))
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

// Minimal, tolerant .xlsx reader (values only) built on JSZip. Ignores comments, drawings and styles.
export type SheetRows = Record<string, Record<string, unknown>[]>

const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+/g, '')
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}

export type SheetGrids = Record<string, unknown[][]>

export async function readWorkbook(file: File): Promise<SheetRows>
export async function readWorkbook(file: File, raw: true): Promise<SheetGrids>
export async function readWorkbook(file: File, raw = false): Promise<SheetRows | SheetGrids> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const parse = async (path: string) => {
    const f = zip.file(path)
    return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null
  }
  const shared: string[] = []
  const ss = await parse('xl/sharedStrings.xml')
  ss?.querySelectorAll('si').forEach((si) => shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')))

  // Which number formats are dates
  const dateStyles = new Set<number>()
  const styles = await parse('xl/styles.xml')
  if (styles) {
    const custom = new Map<number, string>()
    styles.querySelectorAll('numFmts numFmt').forEach((f) => custom.set(Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? ''))
    styles.querySelectorAll('cellXfs xf').forEach((xf, i) => {
      const id = Number(xf.getAttribute('numFmtId'))
      const code = custom.get(id) ?? ''
      if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /(^|[^"\\])[dy]/i.test(code.replace(/"[^"]*"/g, ''))) dateStyles.add(i)
    })
  }

  const wb = await parse('xl/workbook.xml')
  const rels = await parse('xl/_rels/workbook.xml.rels')
  const target = new Map<string, string>()
  rels?.querySelectorAll('Relationship').forEach((r) => target.set(r.getAttribute('Id') ?? '', r.getAttribute('Target') ?? ''))
  const out: SheetRows | SheetGrids = {}
  for (const sh of Array.from(wb?.getElementsByTagName('sheet') ?? [])) {
    const name = sh.getAttribute('name') ?? ''
    const rid = sh.getAttribute('r:id') ?? sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? ''
    let t = target.get(rid) ?? ''
    t = t.startsWith('/') ? t.slice(1) : 'xl/' + t
    const doc = await parse(t)
    if (!doc) continue
    const grid: Map<number, Map<number, unknown>> = new Map()
    doc.querySelectorAll('sheetData row').forEach((row) => {
      const r = Number(row.getAttribute('r'))
      const cells = new Map<number, unknown>()
      row.querySelectorAll('c').forEach((c) => {
        const type = c.getAttribute('t')
        const s = Number(c.getAttribute('s') ?? -1)
        const v = c.getElementsByTagName('v')[0]?.textContent
        let val: unknown = null
        if (type === 's') val = v != null ? shared[Number(v)] : null
        else if (type === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent).join('')
        else if (type === 'str' || type === 'e') val = v ?? null
        else if (type === 'b') val = v === '1'
        else if (v != null && v !== '') {
          const num = Number(v)
          val = dateStyles.has(s) ? new Date(Math.round((num - 25569) * 864e5)) : num
        }
        if (val !== null && val !== '') cells.set(colIndex(c.getAttribute('r') ?? 'A'), val)
      })
      if (cells.size) grid.set(r, cells)
    })
    if (raw) {
      const maxR = Math.max(0, ...grid.keys())
      const g: unknown[][] = []
      for (let r = 1; r <= maxR; r++) {
        const cells = grid.get(r)
        const arr: unknown[] = []
        if (cells) for (const [c, v] of cells) arr[c - 1] = v
        g.push(arr)
      }
      ;(out as unknown as SheetGrids)[name] = g
      continue
    }
    const headerRow = grid.get(1)
    const rows: Record<string, unknown>[] = []
    if (headerRow) {
      for (const [r, cells] of [...grid.entries()].sort((a, b) => a[0] - b[0])) {
        if (r === 1) continue
        const obj: Record<string, unknown> = {}
        for (const [col, h] of headerRow) obj[String(h).trim()] = cells.get(col) ?? null
        rows.push(obj)
      }
    }
    ;(out as SheetRows)[name] = rows
  }
  return out
}

export function toISODate(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v).trim()
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  return null
}

/** Asks before an export and says what will be in the file. */
export function confirmExport(what: string, rows: number, opts: { project?: string; from?: string; to?: string } = {}) {
  const d = (x?: string) => (x ? x.split('-').reverse().join('.') : '')
  const range = opts.from || opts.to ? `${d(opts.from) || 'əvvəldən'} – ${d(opts.to) || 'bu günə qədər'}` : 'bütün tarixlər'
  const lines = [`${what} Excel faylına çıxarılsın?`, '', `Layihə: ${opts.project || 'bütün layihələr'}`, `Tarix: ${range}`, `Sətir sayı: ${rows}`]
  if (!rows) { window.alert('Çıxarmaq üçün sətir yoxdur. Filtrləri yoxlayın.'); return false }
  return window.confirm(lines.join('\n'))
}
