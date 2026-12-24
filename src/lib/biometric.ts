// Fingerprint / Face ID app lock (Sabit, Dec 25). Uses the phone's own screen lock through WebAuthn.
// It only guards an already signed-in session on this device: nothing is sent to the server, and
// "Parolla daxil ol" on the lock screen signs out, so the password is always the way back in.

const key = (userId: string) => `metafor-bio:${userId}`
const LOCK_AFTER_MS = 5 * 60 * 1000 // lock again when the app has been in the background this long

const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))

export async function bioSupported(): Promise<boolean> {
  try {
    return typeof window.PublicKeyCredential !== 'undefined' &&
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch { return false }
}

export const bioEnabled = (userId: string) => Boolean(localStorage.getItem(key(userId)))

export async function enableBio(userId: string, name: string): Promise<void> {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'Metafor', id: location.hostname },
      user: { id: random(16), name: name || 'Metafor', displayName: name || 'Metafor' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    },
  }) as PublicKeyCredential | null
  if (!cred) throw new Error('Barmaq izi qeydə alınmadı.')
  localStorage.setItem(key(userId), b64(cred.rawId))
}

export const disableBio = (userId: string) => localStorage.removeItem(key(userId))

export async function unlockBio(userId: string): Promise<boolean> {
  const id = localStorage.getItem(key(userId))
  if (!id) return true
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: unb64(id), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60000,
      },
    })
    return Boolean(res)
  } catch { return false }
}

// Remembers when the app went to the background, so a quick switch to WhatsApp doesn't lock it.
let hiddenAt = 0
export function watchBackground(onLockDue: () => void): () => void {
  const f = () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS) { hiddenAt = 0; onLockDue() }
  }
  document.addEventListener('visibilitychange', f)
  return () => document.removeEventListener('visibilitychange', f)
}
