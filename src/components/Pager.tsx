/** Page numbers under a long table: ‹ 1 2 3 … 18 › */
export default function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null
  const nums: (number | '…')[] = []
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i)
    else if (nums[nums.length - 1] !== '…') nums.push('…')
  }
  return (
    <nav className="pager" aria-label="Səhifələr">
      <button type="button" className="secondary small" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Əvvəlki səhifə">‹</button>
      {nums.map((n, i) => n === '…'
        ? <span key={`g${i}`} className="muted">…</span>
        : <button type="button" key={n} className={n === page ? 'small' : 'secondary small'} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{n}</button>)}
      <button type="button" className="secondary small" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Növbəti səhifə">›</button>
    </nav>
  )
}
