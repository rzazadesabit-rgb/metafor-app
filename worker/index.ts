import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { Extracted } from './schema'

interface Env {
  ASSETS: Fetcher
  ANTHROPIC_API_KEY?: string
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
}

interface ReadRequest {
  file: string // base64
  media_type: string
  suppliers: { id: string; name: string; vat_no: string | null }[]
  budget: { id: string; project_code: string; item_code: string; description: string; unit: string; unit_price: number }[]
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const SYSTEM = `You read supplier invoices, receipts and waybills for Metafor, an MEP (mechanical, electrical, plumbing) contractor in Azerbaijan. Documents are usually in Azerbaijani, Russian, Turkish or English; amounts are in AZN unless stated.

Extract the header and every item line exactly as printed. Rules:
- Copy numbers exactly; use a dot as the decimal separator. Never guess a number you cannot read: give your best reading and list the field in uncertain_fields.
- unit_price is the unit price as printed. Decide prices_vat_mode from the document: "Included" if printed unit prices already include ƏDV/НДС/VAT, "Excluded" if VAT is added on top of the line totals, "No VAT" if the document has no VAT.
- Match the supplier to the known suppliers list by name or VÖEN (tax id); use its id, or null if none fits.
- For each line, set matched_budget_item_id to the id of the budget item describing the same product (same type, size/diameter, material), or null if none clearly fits. Do not match on a loose resemblance.
- Put a field in uncertain_fields whenever the print is blurry, handwritten, cut off, or the match is doubtful. It is better to flag too much than too little: a person will check every flagged field.
- Skip subtotal, discount-summary and total rows; they are not items.`

async function readDocument(req: Request, env: Env): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'Document reading is not set up yet (missing ANTHROPIC_API_KEY).' }, 503)

  // Only signed-in Metafor users may use this endpoint.
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Not signed in' }, 401)
  const who = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` } })
  if (!who.ok) return json({ error: 'Not signed in' }, 401)

  let body: ReadRequest
  try { body = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
  const isPdf = body.media_type === 'application/pdf'
  if (!body.file || (!isPdf && !IMAGE_TYPES.includes(body.media_type))) return json({ error: 'Send a photo (JPEG/PNG) or a PDF.' }, 400)
  if (body.file.length > 30_000_000) return json({ error: 'File is too large.' }, 413)

  const docBlock: Anthropic.Beta.BetaContentBlockParam = isPdf
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: body.file } }
    : { type: 'image', source: { type: 'base64', media_type: body.media_type as 'image/jpeg', data: body.file } }

  const context = `Known suppliers (id | name | VÖEN):\n${(body.suppliers ?? []).slice(0, 500).map((s) => `${s.id} | ${s.name} | ${s.vat_no ?? ''}`).join('\n') || '(none)'}\n\n` +
    `Budget items (id | project | code | description | unit | budget unit price excl. VAT):\n${(body.budget ?? []).slice(0, 2000).map((b) => `${b.id} | ${b.project_code} | ${b.item_code} | ${b.description} | ${b.unit} | ${b.unit_price}`).join('\n') || '(none)'}`

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: zodOutputFormat(Extracted) },
      system: SYSTEM,
      messages: [{ role: 'user', content: [docBlock, { type: 'text', text: `${context}\n\nExtract this document.` }] }],
    })
    if (response.stop_reason === 'refusal') return json({ error: 'The document could not be read. Please enter it manually.' }, 422)
    if (response.stop_reason === 'max_tokens') return json({ error: 'The document is too long to read in one go. Please enter it manually.' }, 422)
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    const parsed = Extracted.safeParse(JSON.parse(text))
    if (!parsed.success) return json({ error: 'The reading came back incomplete. Please try again.' }, 502)
    // Drop ids the model invented.
    const supplierIds = new Set((body.suppliers ?? []).map((s) => s.id))
    const budgetIds = new Set((body.budget ?? []).map((b) => b.id))
    const out = parsed.data
    if (out.matched_supplier_id && !supplierIds.has(out.matched_supplier_id)) out.matched_supplier_id = null
    for (const l of out.lines) if (l.matched_budget_item_id && !budgetIds.has(l.matched_budget_item_id)) l.matched_budget_item_id = null
    return json({ result: out, usage: response.usage })
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The Anthropic API key is not valid.' }, 500)
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Too many documents at once. Try again in a minute.' }, 429)
    if (e instanceof Anthropic.APIError) return json({ error: `Reading service error (${e.status}). Try again or enter manually.` }, 502)
    return json({ error: 'Could not read the document. Try again or enter manually.' }, 500)
  }
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/api/read-document' && req.method === 'POST') return readDocument(req, env)
    if (url.pathname === '/api/health') return json({ ok: true, reading: !!env.ANTHROPIC_API_KEY })
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404)
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<Env>
