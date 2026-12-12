// Copies the free on-device OCR engine (tesseract.js) and its language data into public/ocr,
// so the app serves them itself and needs no outside service.
import fs from 'fs'
import path from 'path'
const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, 'public', 'ocr')
fs.mkdirSync(path.join(out, 'core'), { recursive: true })
fs.mkdirSync(path.join(out, 'lang'), { recursive: true })
const nm = (p) => path.join(root, 'node_modules', p)
fs.copyFileSync(nm('tesseract.js/dist/worker.min.js'), path.join(out, 'worker.min.js'))
for (const f of fs.readdirSync(nm('tesseract.js-core'))) if (/lstm\.wasm\.js$/.test(f)) fs.copyFileSync(nm('tesseract.js-core/' + f), path.join(out, 'core', f))
for (const l of ['aze', 'eng']) fs.copyFileSync(nm(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`), path.join(out, 'lang', `${l}.traineddata.gz`))
console.log('OCR files copied to public/ocr')
