export type Role = 'admin' | 'employee'
export type VatMode = 'Included' | 'Excluded' | 'No VAT'
export const VAT_MODES: VatMode[] = ['Excluded', 'Included', 'No VAT']
export const CATEGORIES = ['Materials', 'Labour', 'Transport', 'Tools', 'Equipment rental', 'Other'] as const
export const PAYMENT_TYPES = ['Payment', 'Deposit', 'Deposit Return', 'Refund', 'Reimbursement'] as const
export const PAYMENT_METHODS = ['Cash', 'Bank transfer', 'Employee own money'] as const
export const PROJECT_STATUSES = ['Active', 'On hold', 'Completed'] as const
export const DEFAULT_VAT_RATE = 0.18

export interface Profile { id: string; full_name: string; role: Role; phone: string | null; active: boolean; avatar_url?: string | null; job_title?: string | null; notify_uploads?: boolean; notify_over_budget?: boolean }
export interface Project { id: string; code: string; name: string; client: string | null; status: string }
export interface Supplier { id: string; name: string; vat_no: string | null; phone: string | null }
export interface BudgetItem {
  id: string; project_id: string; item_code: string; description: string; unit: string; quantity: number; unit_price: number
  material_price?: number | null; labour_price?: number | null; brand?: string | null; section?: string | null
}
export interface Purchase {
  id: string; purchase_no: string; purchase_date: string; supplier_id: string | null; document_no: string | null
  note: string | null; recorded_by: string; created_at: string
  currency?: 'AZN' | 'USD' | 'EUR'; fx_rate?: number
  status: 'reading' | 'review' | 'confirmed' | 'rejected'; draft: ClaudeDraft | null; draft_project_id: string | null
  ai_read_at: string | null; ai_error: string | null
}
// What the scheduled Claude task read from the uploaded documents (purchases.draft).
export interface ClaudeDraft {
  date?: string | null; document_no?: string | null; supplier_name?: string | null; supplier_vat_no?: string | null
  vat_mode?: VatMode | null; vat_rate?: number | null; doc_total?: number | null; net_total?: number | null
  paid_hint?: string | null; notes?: string | null; unsure_fields?: string[]
  lines?: { description: string; brand: string | null; unit: string; quantity: number; unit_price: number; unsure?: boolean; budget_item_id?: string | null }[]
}
export interface LineChecked {
  id: string; purchase_id: string; project_id: string; budget_item_id: string | null; description: string
  brand: string | null; category: string; unit: string; quantity: number; doc_unit_price: number; orig_unit_price?: number | null; vat_mode: VatMode
  vat_rate: number; net_unit_price: number; net_total: number; vat_amount: number; gross_total: number
  purchase_no: string; purchase_date: string; supplier_id: string | null; document_no: string | null; recorded_by: string
  supplier_name: string | null; project_code: string; project_name: string; budget_item_code: string | null
  budget_unit_price: number | null; price_diff_pct: number | null; budget_check: 'OK' | 'Over budget' | 'Not in budget' | 'Return'
  recorded_by_name: string | null
}
export interface Payment {
  id: string; payment_no: string; payment_date: string; type: string; method: string; amount: number
  supplier_id: string | null; purchase_id: string | null; project_id: string | null; employee_id: string | null
  note: string | null; recorded_by: string; created_at: string; cost_category?: string | null
}
export interface EditRequest {
  id: string; table_name: 'purchases' | 'purchase_lines' | 'payments'; record_id: string; action: 'update' | 'delete'
  changes: Record<string, unknown> | null; reason: string | null; status: string; requested_by: string
  decided_by: string | null; decided_at: string | null; created_at: string
}
export interface DocumentRow { id: string; purchase_id: string | null; project_id: string | null; storage_path: string; file_name: string; created_at: string }

export interface BoqImport {
  id: string; project_id: string; storage_path: string; file_name: string; status: 'reading' | 'review' | 'done'
  draft: { items: { code: string; description: string; unit: string; quantity: number; brand: string | null; section: string | null; material_price: number | null; labour_price: number | null; unit_price: number | null }[]; notes: string | null } | null
  ai_read_at: string | null; ai_error: string | null; created_at: string
}
