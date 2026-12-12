export const azn = (n: number | null | undefined) =>
  n == null ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const pct = (n: number | null | undefined) =>
  n == null ? '' : `${n > 0 ? '+' : ''}${(Number(n) * 100).toFixed(1)}%`
export const fmtDate = (d: string | null | undefined) => {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${day}.${m}.${y}`
}
export const today = () => new Date().toISOString().slice(0, 10)
