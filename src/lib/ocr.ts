// Free, on-device reading of invoice photos and PDFs.
// PDFs with a text layer are read directly (exact); photos and scanned PDFs go through OCR.

export interface ReadResult { text: string; method: 'pdf-text' | 'ocr'; confidence: number | null }
type Progress = (msg: string, pct: number) => void

async function pdfjs() {
  const lib = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  lib.GlobalWorkerOptions.workerSrc = workerUrl
  return lib
}

// group text items into lines by their vertical position, left to right
function itemsToLines(items: { str: string; transform: number[] }[]): string {
  const rows = new Map<number, [number, string][]>()
  for (const it of items) {
    if (!it.str?.trim()) continue
    const y = Math.round(it.transform[5] / 3)
    if (!rows.has(y)) rows.set(y, [])
    rows.get(y)!.push([it.transform[4], it.str])
  }
  return [...rows.entries()].sort((a, b) => b[0] - a[0])
    .map(([, r]) => r.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('  ')).join('\n')
}

async function ocrImages(images: (Blob | HTMLCanvasElement)[], progress: Progress): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import('tesseract.js')
  progress('Loading the reader (first time only)…', 5)
  const worker = await createWorker(['aze', 'eng'], 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/core',
    langPath: '/ocr/lang',
    gzip: true,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') progress('Reading the document…', 20 + Math.round(m.progress * 75))
      else if (m.status.startsWith('loading')) progress('Loading the reader (first time only)…', 5 + Math.round(m.progress * 15))
    },
  })
  try {
    let text = '', conf = 0
    for (const img of images) {
      const r = await worker.recognize(img)
      text += r.data.text + '\n'; conf += r.data.confidence
    }
    return { text, confidence: conf / images.length }
  } finally { await worker.terminate() }
}

export async function readDocument(file: File, progress: Progress): Promise<ReadResult> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    progress('Opening PDF…', 3)
    const lib = await pdfjs()
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    const pages = Math.min(doc.numPages, 3)
    let text = ''
    for (let i = 1; i <= pages; i++) {
      const tc = await (await doc.getPage(i)).getTextContent()
      text += itemsToLines(tc.items as { str: string; transform: number[] }[]) + '\n'
    }
    if (text.replace(/\s/g, '').length > 40) return { text, method: 'pdf-text', confidence: null }
    // scanned PDF: draw the pages and OCR them
    const canvases: HTMLCanvasElement[] = []
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i)
      const vp = page.getViewport({ scale: 2.5 })
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height
      await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vp }).promise
      canvases.push(c)
    }
    const r = await ocrImages(canvases, progress)
    return { text: r.text, method: 'ocr', confidence: r.confidence }
  }
  const r = await ocrImages([file], progress)
  return { text: r.text, method: 'ocr', confidence: r.confidence }
}
