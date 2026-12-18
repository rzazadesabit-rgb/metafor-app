// Units offered in drop-downs (Sabit's list, Dec 18, plus a few for labour/transport).
export const UNITS = ['metr', 'ədəd', 'm²', 'm³', 'paçka', 'qutu', 'kq', 'balon', 'komplekt', 'ton', 'litr', 'top', 'rulon', 'saat', 'gün', 'xidmət'] as const

const ALIASES: [RegExp, string][] = [
  [/^(m|mt|metr|metre|meter|м|пм|п\.м\.?|lm|m\.?)$/i, 'metr'],
  [/^(ədəd|eded|əd|ed|pcs?|pc\.?|ea|each|nos?|unit|шт\.?|adet|ad)$/i, 'ədəd'],
  [/^(m2|m²|kv\.?\s?m|sqm|м2|м²)$/i, 'm²'],
  [/^(m3|m³|kub|куб|м3|м³)$/i, 'm³'],
  [/^(paçka|pacha|packa|paçka|pack|pak|paket|pkt|упак\.?|pach)$/i, 'paçka'],
  [/^(qutu|kutu|box|bx|кор\.?)$/i, 'qutu'],
  [/^(kq|kg|кг|kilo)$/i, 'kq'],
  [/^(balon|ballon|баллон|cyl)$/i, 'balon'],
  [/^(komplekt|kompl\.?|set|dəst|dest|kit|компл\.?)$/i, 'komplekt'],
  [/^(ton|t|tn|т)$/i, 'ton'],
  [/^(litr|litre|liter|l|lt|л)$/i, 'litr'],
  [/^(top)$/i, 'top'],
  [/^(roll|rulon|рул\.?)$/i, 'rulon'],
  [/^(saat|hr|hour|h|час)$/i, 'saat'],
  [/^(gün|gun|day|день)$/i, 'gün'],
  [/^(xidmət|xidmet|service|reys|trip)$/i, 'xidmət'],
]
/** Map whatever a document or Excel says ("pcs", "m.", "шт") to one of UNITS; unknown values are kept as written. */
export function normUnit(raw: string | null | undefined): string {
  const v = String(raw ?? '').trim()
  if (!v) return 'ədəd'
  for (const [re, u] of ALIASES) if (re.test(v)) return u
  return v
}
