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

export type SheetRows = Record<string, Record<string, unknown>[]>

// Reads every sheet into an array of objects keyed by the header row.
export async function readWorkbook(file: File): Promise<SheetRows> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const out: SheetRows = {}
  wb.eachSheet((ws) => {
    const headers: string[] = []
    ws.getRow(1).eachCell((cell, col) => { headers[col] = String(cell.value ?? '').trim() })
    const rows: Record<string, unknown>[] = []
    ws.eachRow((row, n) => {
      if (n === 1) return
      const obj: Record<string, unknown> = {}
      let any = false
      row.eachCell((cell, col) => {
        const h = headers[col]
        if (!h) return
        let v: unknown = cell.value
        if (v && typeof v === 'object' && 'result' in (v as object)) v = (v as { result: unknown }).result
        if (v && typeof v === 'object' && 'richText' in (v as object)) v = (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('')
        if (v !== null && v !== undefined && v !== '') any = true
        obj[h] = v
      })
      if (any) rows.push(obj)
    })
    out[ws.name] = rows
  })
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
