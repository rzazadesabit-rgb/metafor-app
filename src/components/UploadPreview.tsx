import { useEffect, useRef, useState } from 'react'
import { Crop, FileText, RotateCw, Sparkles, X } from 'lucide-react'

// Shown after a photo/PDF is picked and before anything is uploaded: the person checks the picture,
// crops the edges, can make it clearer, and confirms. Returns the (edited) files.

type Rect = { x: number; y: number; w: number; h: number } // fractions of the image, 0..1
interface Item { file: File; url: string; isImage: boolean; crop: Rect; enhance: boolean; rotate: number }
const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 }
const MAX_SIDE = 3200

export default function UploadPreview({ files, onCancel, onConfirm, busy, children }: {
  files: File[]; onCancel: () => void; onConfirm: (files: File[]) => void; busy?: boolean; children?: React.ReactNode
}) {
  const [items, setItems] = useState<Item[]>(() => files.map((f) => ({
    file: f, url: URL.createObjectURL(f), isImage: f.type.startsWith('image/'), crop: FULL, enhance: false, rotate: 0,
  })))
  const [cur, setCur] = useState(0)
  const [cropping, setCropping] = useState(false)
  const [working, setWorking] = useState(false)
  const [preview, setPreview] = useState('')
  useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  const it = items[cur]
  const patch = (p: Partial<Item>) => setItems(items.map((x, i) => (i === cur ? { ...x, ...p } : x)))

  // live preview of rotation + enhancement (crop is shown with the frame while editing)
  useEffect(() => {
    let alive = true
    if (!it?.isImage || cropping) { setPreview(''); return }
    if (!it.enhance && !it.rotate && it.crop === FULL) { setPreview(''); return }
    render(it, 1400).then((c) => { if (alive) setPreview(c.toDataURL('image/jpeg', 0.85)) })
    return () => { alive = false }
  }, [it, cropping])

  async function confirm() {
    setWorking(true)
    try {
      const out: File[] = []
      for (const x of items) {
        if (!x.isImage || (!x.enhance && !x.rotate && x.crop === FULL)) { out.push(x.file); continue }
        const c = await render(x, MAX_SIDE)
        const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.92))
        out.push(new File([blob], x.file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }))
      }
      onConfirm(out)
    } finally { setWorking(false) }
  }

  return (
    <div className="modal-back" role="dialog" aria-modal="true">
      <div className="modal upload-preview">
        <div className="actions" style={{ justifyContent: 'space-between', margin: 0 }}>
          <h2 style={{ margin: 0 }}>Göndərməzdən əvvəl yoxlayın</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Bağla"><X /></button>
        </div>
        {items.length > 1 && (
          <div className="thumbs">
            {items.map((x, i) => (
              <button type="button" key={i} className={i === cur ? 'on' : ''} onClick={() => { setCropping(false); setCur(i) }}>
                {x.isImage ? <img src={x.url} alt="" /> : <FileText />}<span>{i + 1}</span>
              </button>
            ))}
          </div>
        )}
        <div className="stage">
          {it.isImage
            ? cropping ? <CropBox url={it.url} rotate={it.rotate} value={it.crop} onChange={(crop) => patch({ crop })} />
              : <img src={preview || it.url} alt="Seçilmiş sənəd" />
            : <div className="pdf-note"><FileText size={40} /><div>{it.file.name}</div><div className="muted">PDF olduğu kimi göndəriləcək.</div></div>}
        </div>
        {it.isImage && (
          <div className="actions tools">
            <button type="button" className={`secondary ${cropping ? 'active' : ''}`} onClick={() => setCropping(!cropping)}><Crop size={16} />{cropping ? 'Kəsməni bitir' : 'Kənarları kəs'}</button>
            {it.crop !== FULL && !cropping && <button type="button" className="secondary" onClick={() => patch({ crop: FULL })}>Kəsməni ləğv et</button>}
            <button type="button" className="secondary" onClick={() => patch({ rotate: (it.rotate + 90) % 360, crop: FULL })}><RotateCw size={16} />Döndər</button>
            <label className="check"><input type="checkbox" checked={it.enhance} onChange={(e) => patch({ enhance: e.target.checked })} /><Sparkles size={16} /> Keyfiyyəti yaxşılaşdır</label>
          </div>
        )}
        {children}
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="secondary" onClick={onCancel} disabled={busy || working}>Ləğv et</button>
          <button type="button" onClick={confirm} disabled={busy || working || cropping}>{busy || working ? 'Göndərilir…' : items.length > 1 ? `${items.length} faylı göndər` : 'Göndər'}</button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- crop frame
function CropBox({ url, rotate, value, onChange }: { url: string; rotate: number; value: Rect; onChange: (r: Rect) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState(url)
  useEffect(() => { if (!rotate) { setSrc(url); return } render({ url, rotate, crop: FULL, enhance: false } as Item, 1400).then((c) => setSrc(c.toDataURL('image/jpeg', 0.85))) }, [url, rotate])
  const drag = (mode: string) => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation()
    const el = box.current!; const r0 = el.getBoundingClientRect(); const start = { ...value }; const sx = e.clientX; const sy = e.clientY
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / r0.width; const dy = (ev.clientY - sy) / r0.height
      let { x, y, w, h } = start; const min = 0.08
      if (mode === 'move') { x = clamp(x + dx, 0, 1 - w); y = clamp(y + dy, 0, 1 - h) }
      if (mode.includes('l')) { const nx = clamp(x + dx, 0, x + w - min); w += x - nx; x = nx }
      if (mode.includes('r')) w = clamp(w + dx, min, 1 - x)
      if (mode.includes('t')) { const ny = clamp(y + dy, 0, y + h - min); h += y - ny; y = ny }
      if (mode.includes('b')) h = clamp(h + dy, min, 1 - y)
      onChange({ x, y, w, h })
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const pc = (n: number) => `${n * 100}%`
  return (
    <div className="crop-box" ref={box}>
      <img src={src} alt="" draggable={false} />
      <div className="crop-shade" style={{ left: pc(value.x), top: pc(value.y), width: pc(value.w), height: pc(value.h) }} onPointerDown={drag('move')}>
        {['tl', 'tr', 'bl', 'br', 't', 'b', 'l', 'r'].map((m) => <span key={m} className={`h h-${m}`} onPointerDown={drag(m)} />)}
      </div>
    </div>
  )
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

// ---------------------------------------------------------------- image processing
function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
}

async function render(x: Pick<Item, 'url' | 'rotate' | 'crop' | 'enhance'>, maxSide: number): Promise<HTMLCanvasElement> {
  const img = await loadImg(x.url)
  // rotate first, then crop in the rotated picture's coordinates
  const rot = document.createElement('canvas')
  const turned = x.rotate % 180 !== 0
  rot.width = turned ? img.naturalHeight : img.naturalWidth; rot.height = turned ? img.naturalWidth : img.naturalHeight
  const rc = rot.getContext('2d')!
  rc.translate(rot.width / 2, rot.height / 2); rc.rotate((x.rotate * Math.PI) / 180)
  rc.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  const sx = x.crop.x * rot.width; const sy = x.crop.y * rot.height; const sw = x.crop.w * rot.width; const sh = x.crop.h * rot.height
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const c = document.createElement('canvas'); c.width = Math.round(sw * scale); c.height = Math.round(sh * scale)
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(rot, sx, sy, sw, sh, 0, 0, c.width, c.height)
  if (x.enhance) enhance(ctx, c.width, c.height)
  return c
}

// Makes a phone photo of paper easier to read: removes the grey/yellow cast and uneven light, stretches
// contrast and sharpens text a little. Colours stay, nothing is invented.
function enhance(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const im = ctx.getImageData(0, 0, w, h); const d = im.data; const n = w * h
  // 1) paper white balance + levels from the brightest/darkest 1%
  const hist = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) hist[(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0]++
  let lo = 0; let hi = 255; let acc = 0
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break } }
  acc = 0
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.04) { hi = v; break } }
  let rs = 0; let gs = 0; let bs = 0; let cnt = 0
  for (let i = 0; i < d.length; i += 4) { const y = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; if (y >= hi) { rs += d[i]; gs += d[i + 1]; bs += d[i + 2]; cnt++ } }
  const wr = cnt ? rs / cnt : 255; const wg = cnt ? gs / cnt : 255; const wb = cnt ? bs / cnt : 255
  const span = Math.max(40, hi - lo)
  const lut = (v: number, white: number) => clamp(((v * (hi / Math.max(1, white)) - lo) / span) * 255, 0, 255)
  // gentle S-curve so text gets darker and paper whiter
  const curve = new Float32Array(256); for (let v = 0; v < 256; v++) { const t = v / 255; curve[v] = 255 * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)) * 0.5 + v * 0.5 }
  for (let i = 0; i < d.length; i += 4) {
    d[i] = curve[lut(d[i], wr) | 0]; d[i + 1] = curve[lut(d[i + 1], wg) | 0]; d[i + 2] = curve[lut(d[i + 2], wb) | 0]
  }
  // 2) light unsharp mask (3x3)
  const src = new Uint8ClampedArray(d)
  const k = 0.6
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const o = (y * w + x) * 4
      for (let ch = 0; ch < 3; ch++) {
        const c0 = src[o + ch]
        const blur = (src[o + ch - 4] + src[o + ch + 4] + src[o + ch - w * 4] + src[o + ch + w * 4] + c0 * 4) / 8
        d[o + ch] = clamp(c0 + (c0 - blur) * k * 2, 0, 255)
      }
    }
  }
  ctx.putImageData(im, 0, 0)
}
