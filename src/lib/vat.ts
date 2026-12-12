import type { VatMode } from './types'

// Mirrors the generated columns in the database so the form can preview totals.
export function lineTotals(qty: number, docPrice: number, mode: VatMode, rate: number) {
  const net = mode === 'Included' ? docPrice / (1 + rate) : docPrice
  const netTotal = round2(qty * net)
  const vat = mode === 'No VAT' ? 0 : round2(qty * net * rate)
  return { netUnit: net, netTotal, vat, gross: round2(netTotal + vat) }
}

export function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function budgetStatus(netUnit: number, budgetUnit: number | null | undefined, qty = 1) {
  if (qty < 0) return 'Return' as const
  if (budgetUnit == null) return 'Not in budget' as const
  return Math.round(netUnit * 1e4) > Math.round(budgetUnit * 1e4) ? ('Over budget' as const) : ('OK' as const)
}
