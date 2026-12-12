import { z } from 'zod'

export const ExtractedLine = z.object({
  description: z.string().describe('Item description exactly as on the document'),
  brand: z.string().nullable().describe('Brand / manufacturer if shown'),
  unit: z.string().describe('Unit of measure, e.g. m, pcs, kg, set'),
  quantity: z.number().describe('Quantity; negative only for returned items'),
  unit_price: z.number().describe('Unit price exactly as printed on the document (before or after VAT as printed)'),
  line_total: z.number().nullable().describe('Line total as printed, if shown'),
  matched_budget_item_id: z.string().nullable().describe('id of the budget item this line corresponds to, or null'),
  uncertain_fields: z.array(z.enum(['description', 'brand', 'unit', 'quantity', 'unit_price', 'line_total', 'matched_budget_item_id']))
    .describe('Fields of this line you could not read with confidence'),
})

export const Extracted = z.object({
  supplier_name: z.string().nullable(),
  supplier_vat_no: z.string().nullable().describe('Supplier tax id (VÖEN) if shown'),
  matched_supplier_id: z.string().nullable().describe('id of the known supplier that issued the document, or null'),
  document_no: z.string().nullable().describe('Invoice / receipt / waybill number'),
  document_date: z.string().nullable().describe('Document date as YYYY-MM-DD'),
  prices_vat_mode: z.enum(['Included', 'Excluded', 'No VAT']).describe('Whether the printed unit prices include VAT, exclude VAT, or the document has no VAT'),
  vat_rate_percent: z.number().nullable().describe('VAT rate in percent, e.g. 18'),
  document_total: z.number().nullable().describe('Grand total payable as printed'),
  lines: z.array(ExtractedLine),
  uncertain_fields: z.array(z.enum(['supplier_name', 'supplier_vat_no', 'matched_supplier_id', 'document_no', 'document_date', 'prices_vat_mode', 'vat_rate_percent', 'document_total']))
    .describe('Header fields you could not read with confidence'),
  notes: z.string().nullable().describe('Short note for the person checking, e.g. a handwritten correction or an unreadable area; null if none'),
})
export type ExtractedT = z.infer<typeof Extracted>
