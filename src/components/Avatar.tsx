import type { Profile } from '../lib/types'

export function initialsOf(name?: string | null) {
  return (name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
}

export default function Avatar({ p, size = 32 }: { p?: Pick<Profile, 'full_name' | 'avatar_url'> | null; size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) }
  if (p?.avatar_url) return <img className="avatar" style={style} src={p.avatar_url} alt={p.full_name} />
  return <span className="avatar" style={style}>{initialsOf(p?.full_name)}</span>
}
