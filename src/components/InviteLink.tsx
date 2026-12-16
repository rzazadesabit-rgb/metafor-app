import { useState } from 'react'
import { Copy, MessageCircle } from 'lucide-react'

// Shows a one-time sign-in link with buttons to send it on WhatsApp or copy it.
export default function InviteLink({ name, link, onClose }: { name: string; link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const text = `Salam${name ? ` ${name.split(' ')[0]}` : ''}! Metafor app-a giriş üçün bu linki açın və özünüzə parol təyin edin: ${link}\n\nSonra app: https://app.metafor.az`
  return (
    <div className="card" style={{ borderLeft: '4px solid var(--green)' }}>
      <strong>{name} üçün giriş linki hazırdır.</strong>
      <p className="muted">Link bir dəfəlikdir və 24 saat ərzində işləyir. İşçi onu açıb parolunu təyin edəcək, sonra e-poçtu və parolu ilə daxil olacaq.</p>
      <div className="actions">
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp-da göndər</a>
        <button className="secondary" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true) }}><Copy />{copied ? 'Kopyalandı' : 'Kopyala'}</button>
        <button className="secondary" onClick={onClose}>Bağla</button>
      </div>
    </div>
  )
}
