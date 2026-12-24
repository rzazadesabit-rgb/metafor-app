// Light / dark look (Sabit, Dec 25). Saved on this device; "system" follows the phone's own setting.
export type Theme = 'light' | 'dark' | 'system'
const KEY = 'metafor-theme'
const mq = () => window.matchMedia('(prefers-color-scheme: dark)')

export const getTheme = (): Theme => (localStorage.getItem(KEY) as Theme) || 'light'

export function applyTheme(t: Theme = getTheme()) {
  const dark = t === 'dark' || (t === 'system' && mq().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#16202b' : '#13619b')
}

export function setTheme(t: Theme) { localStorage.setItem(KEY, t); applyTheme(t) }

// keep "system" in step when the phone switches between day and night
export function watchSystemTheme() { mq().addEventListener('change', () => { if (getTheme() === 'system') applyTheme() }) }
