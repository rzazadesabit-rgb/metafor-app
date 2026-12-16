// Azerbaijani labels for values that are stored in English in the database.
// The stored values stay the same; only what people see is translated.
const MAP: Record<string, string> = {
  // VAT
  Excluded: 'ƏDV xaric', Included: 'ƏDV daxil', 'No VAT': 'ƏDV-siz',
  // categories
  Materials: 'Material', Labour: 'İşçilik', Transport: 'Nəqliyyat', Tools: 'Alətlər', 'Equipment rental': 'Avadanlıq icarəsi', Other: 'Digər',
  // payment types
  Payment: 'Ödəniş', Deposit: 'Depozit', 'Deposit Return': 'Depozitin qaytarılması', Refund: 'Geri qaytarılan pul', Reimbursement: 'İşçiyə kompensasiya',
  // payment methods
  Cash: 'Nağd', 'Bank transfer': 'Bank köçürməsi', 'Employee own money': 'İşçinin öz pulu',
  // project status
  Active: 'Aktiv', 'On hold': 'Dayandırılıb', Completed: 'Tamamlanıb',
  // budget check
  OK: 'Uyğun', 'Over budget': 'Büdcədən baha', 'Not in budget': 'Büdcədə yoxdur', Return: 'Qaytarma',
  // edit requests
  pending: 'Gözləyir', approved: 'Təsdiqlənib', rejected: 'Rədd edilib', update: 'Dəyişiklik', delete: 'Silinmə',
  // roles
  admin: 'Admin', employee: 'İşçi',
  // units
  pcs: 'ədəd', set: 'dəst', pack: 'paket',
}
export const az = (v: string | null | undefined): string => (v == null ? '' : MAP[v] ?? v)

// Common server error messages, in Azerbaijani
const ERRORS: [RegExp, string][] = [
  [/invalid login credentials/i, 'E-poçt və ya parol yanlışdır.'],
  [/email not confirmed/i, 'E-poçt hələ təsdiqlənməyib.'],
  [/password should be at least/i, 'Parol çox qısadır.'],
  [/duplicate key|already exists|unique/i, 'Bu qeyd artıq mövcuddur.'],
  [/violates row-level security|permission denied/i, 'Bunu etməyə icazəniz yoxdur.'],
  [/failed to fetch|network/i, 'İnternet bağlantısı yoxdur və ya server cavab vermir.'],
  [/rate limit/i, 'Çox sayda cəhd. Bir az sonra yenidən yoxlayın.'],
]
export function azError(e: unknown): string {
  const m = typeof e === 'string' ? e : (e as { message?: string })?.message ?? String(e)
  for (const [re, t] of ERRORS) if (re.test(m)) return t
  return m
}
