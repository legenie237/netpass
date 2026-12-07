// Thème du site : clair, sombre ou automatique (suit le téléphone). Choix gardé sur l'appareil.
import './theme.css';

export type Theme = 'clair' | 'sombre' | 'auto';
const CLE = 'np_theme';

export function lireTheme(): Theme {
  try {
    const v = localStorage.getItem(CLE);
    return v === 'sombre' || v === 'auto' ? v : 'clair';
  } catch {
    return 'clair';
  }
}

export function estSombre(t: Theme = lireTheme()): boolean {
  if (t === 'auto') return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return t === 'sombre';
}

export function appliquerTheme(t: Theme = lireTheme()) {
  const sombre = estSombre(t);
  document.documentElement.classList.toggle('np-sombre', sombre);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', sombre ? '#0b1514' : '#0f766e');
  window.dispatchEvent(new CustomEvent('np-theme'));
}

export function choisirTheme(t: Theme) {
  try {
    localStorage.setItem(CLE, t);
  } catch {}
  appliquerTheme(t);
}

let demarre = false;
export function demarrerTheme() {
  if (demarre) return;
  demarre = true;
  appliquerTheme();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (lireTheme() === 'auto') appliquerTheme();
  });
}
