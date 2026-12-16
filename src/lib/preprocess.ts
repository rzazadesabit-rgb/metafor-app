// Cleans up a photo of an invoice before OCR. Pure functions on pixel arrays, so the
// same code runs in the browser (canvas ImageData) and in tests (Node).
//
// Steps: grayscale -> rescale so text is a good size for Tesseract -> remove uneven
// lighting and shadows -> adaptive black/white -> erase table grid lines, which OCR
// otherwise reads as "|", "1" or "l" and which break the columns apart.

export interface Gray { data: Uint8Array; width: number; height: number }

export interface PrepOptions {
  targetWidth?: number // working width in pixels (default 2400)
  removeLines?: boolean // erase long horizontal/vertical lines (default true)
  binarize?: boolean // adaptive black/white (default true)
}

export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Gray {
  const out = new Uint8Array(width * height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    // a pale coloured background (yellow, blue cells) must stay light: use the brightest channel blend
    const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2]
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    const max = Math.max(r, g, b)
    out[i] = Math.round(0.5 * lum + 0.5 * max)
  }
  return { data: out, width, height }
}

export function resize(img: Gray, width: number): Gray {
  const scale = width / img.width
  const height = Math.max(1, Math.round(img.height * scale))
  const out = new Uint8Array(width * height)
  const src = img.data, sw = img.width, sh = img.height
  if (scale < 1) {
    // area average when shrinking
    for (let y = 0; y < height; y++) {
      const y0 = Math.floor(y / scale), y1 = Math.min(sh, Math.max(y0 + 1, Math.floor((y + 1) / scale)))
      for (let x = 0; x < width; x++) {
        const x0 = Math.floor(x / scale), x1 = Math.min(sw, Math.max(x0 + 1, Math.floor((x + 1) / scale)))
        let s = 0, n = 0
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += src[yy * sw + xx]; n++ }
        out[y * width + x] = s / n
      }
    }
  } else {
    // bilinear when enlarging
    for (let y = 0; y < height; y++) {
      const fy = Math.min(sh - 1, (y + 0.5) / scale - 0.5), y0 = Math.max(0, Math.floor(fy)), y1 = Math.min(sh - 1, y0 + 1), dy = Math.max(0, fy - y0)
      for (let x = 0; x < width; x++) {
        const fx = Math.min(sw - 1, (x + 0.5) / scale - 0.5), x0 = Math.max(0, Math.floor(fx)), x1 = Math.min(sw - 1, x0 + 1), dx = Math.max(0, fx - x0)
        const a = src[y0 * sw + x0], b = src[y0 * sw + x1], c = src[y1 * sw + x0], d = src[y1 * sw + x1]
        out[y * width + x] = (a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy
      }
    }
  }
  return { data: out, width, height }
}

// Paper brightness estimated per block (bright percentile), smoothed; dividing by it removes shadows.
export function flattenLight(img: Gray): Gray {
  const { width: w, height: h, data } = img
  const bs = Math.max(16, Math.round(w / 40))
  const bw = Math.ceil(w / bs), bh = Math.ceil(h / bs)
  const bg = new Float32Array(bw * bh)
  const hist = new Uint32Array(256)
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    hist.fill(0); let n = 0
    for (let y = by * bs; y < Math.min(h, (by + 1) * bs); y++) for (let x = bx * bs; x < Math.min(w, (bx + 1) * bs); x++) { hist[data[y * w + x]]++; n++ }
    let acc = 0, v = 255
    for (let k = 255; k >= 0; k--) { acc += hist[k]; if (acc >= n * 0.1) { v = k; break } }
    bg[by * bw + bx] = Math.max(v, 40)
  }
  // smooth the block grid (3x3 max then mean) so text-heavy blocks don't darken the background
  const sm = new Float32Array(bw * bh)
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let m = 0
    for (let yy = by - 1; yy <= by + 1; yy++) for (let xx = bx - 1; xx <= bx + 1; xx++)
      if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) m = Math.max(m, bg[yy * bw + xx])
    sm[by * bw + bx] = (m + bg[by * bw + bx]) / 2
  }
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, y / bs - 0.5)), y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), dy = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, x / bs - 0.5)), x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), dx = fx - x0
      const b = (sm[y0 * bw + x0] * (1 - dx) + sm[y0 * bw + x1] * dx) * (1 - dy) + (sm[y1 * bw + x0] * (1 - dx) + sm[y1 * bw + x1] * dx) * dy
      out[y * w + x] = Math.min(255, Math.round((data[y * w + x] / b) * 255))
    }
  }
  return { data: out, width: w, height: h }
}

// Sauvola adaptive threshold with integral images. Output: 0 = ink, 255 = paper.
export function binarize(img: Gray, k = 0.25): Gray {
  const { width: w, height: h, data } = img
  const W = w + 1
  const s1 = new Float64Array(W * (h + 1)), s2 = new Float64Array(W * (h + 1))
  for (let y = 0; y < h; y++) {
    let r1 = 0, r2 = 0
    for (let x = 0; x < w; x++) {
      const v = data[y * w + x]; r1 += v; r2 += v * v
      s1[(y + 1) * W + x + 1] = s1[y * W + x + 1] + r1
      s2[(y + 1) * W + x + 1] = s2[y * W + x + 1] + r2
    }
  }
  const r = Math.max(8, Math.round(w / 120))
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1)
      const n = (yb - ya) * (xb - xa)
      const a = s1[yb * W + xb] - s1[ya * W + xb] - s1[yb * W + xa] + s1[ya * W + xa]
      const b = s2[yb * W + xb] - s2[ya * W + xb] - s2[yb * W + xa] + s2[ya * W + xa]
      const m = a / n, sd = Math.sqrt(Math.max(0, b / n - m * m))
      const t = m * (1 + k * (sd / 128 - 1))
      out[y * w + x] = data[y * w + x] < t && data[y * w + x] < 200 ? 0 : 255
    }
  }
  return { data: out, width: w, height: h }
}

// Erase long straight runs of ink (table borders). Text strokes are far shorter.
// A run may wander one pixel up/down per step, so slightly slanted lines in photos are caught too.
export function removeLines(img: Gray): Gray {
  const { width: w, height: h } = img
  const src = img.data
  const data = src.slice()
  const minH = Math.round(w * 0.05), minV = Math.round(h * 0.025)
  const gap = 3
  const wipe = (x: number, y: number) => {
    for (let d = -2; d <= 2; d++) {
      const yy = y + d; if (yy >= 0 && yy < h) data[yy * w + x] = 255
    }
  }
  const wipeV = (x: number, y: number) => {
    for (let d = -2; d <= 2; d++) {
      const xx = x + d; if (xx >= 0 && xx < w) data[y * w + xx] = 255
    }
  }
  const seenH = new Uint8Array(w * h), seenV = new Uint8Array(w * h)
  // horizontal: follow ink left to right, allowing the row to drift by 1 px
  for (let y0 = 0; y0 < h; y0++) for (let x0 = 0; x0 < w; x0++) {
    if (src[y0 * w + x0] !== 0 || seenH[y0 * w + x0]) continue
    const path: number[] = []
    let x = x0, y = y0, miss = 0, lastInk = 0
    while (x < w && miss <= gap) {
      let ny = -1
      for (const d of [0, -1, 1]) { const yy = y + d; if (yy >= 0 && yy < h && src[yy * w + x] === 0) { ny = yy; break } }
      if (ny >= 0) { y = ny; miss = 0; lastInk = path.length; seenH[y * w + x] = 1 } else miss++
      path.push(y); x++
    }
    const len = lastInk + 1
    if (len >= minH) for (let i = 0; i < len; i++) wipe(x0 + i, path[i])
  }
  // vertical
  for (let x0 = 0; x0 < w; x0++) for (let y0 = 0; y0 < h; y0++) {
    if (src[y0 * w + x0] !== 0 || seenV[y0 * w + x0]) continue
    const path: number[] = []
    let y = y0, x = x0, miss = 0, lastInk = 0
    while (y < h && miss <= gap) {
      let nx = -1
      for (const d of [0, -1, 1]) { const xx = x + d; if (xx >= 0 && xx < w && src[y * w + xx] === 0) { nx = xx; break } }
      if (nx >= 0) { x = nx; miss = 0; lastInk = path.length; seenV[y * w + x] = 1 } else miss++
      path.push(x); y++
    }
    const len = lastInk + 1
    if (len >= minV) for (let i = 0; i < len; i++) wipeV(path[i], y0 + i)
  }
  return { data, width: w, height: h }
}

export function prepare(img: Gray, opts: PrepOptions = {}): Gray {
  const target = opts.targetWidth ?? 2400
  let g = img.width === target ? img : resize(img, target)
  g = flattenLight(g)
  if (opts.binarize === false) return g
  g = binarize(g)
  if (opts.removeLines !== false) g = removeLines(g)
  return g
}
