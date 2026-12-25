// Thème du site : clair, sombre ou automatique (suit le téléphone). Choix gardé sur l'appareil.
import './theme.css';

export type Theme = 'clair' | 'sombre' | 'auto';
const CLE = 'np_theme';

export function lireTheme(): Theme {
  try {
    const v = localStorage.getItem(CLE);
    if (v === 'clair' || v === 'sombre' || v === 'auto') return v;
  } catch {
    // sans importance
  }
  // 15/12 (Netpass C) : sombre par défaut dans l'espace connecté ; la page client publique reste claire.
  // Un choix déjà fait sur le téléphone est toujours gardé.
  return typeof document !== 'undefined' && document.documentElement.dataset.npEspace === '1' ? 'sombre' : 'clair';
}

export function estSombre(t: Theme = lireTheme()): boolean {
  if (t === 'auto') return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return t === 'sombre';
}

export function appliquerTheme(t: Theme = lireTheme()) {
  const sombre = estSombre(t);
  document.documentElement.classList.toggle('np-sombre', sombre);
  document.documentElement.dataset.theme = sombre ? 'netpass-sombre' : 'netpass-clair';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', sombre ? '#091211' : '#0f766e');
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

/** L'espace connecté (vendeur, revendeur, admin) est ouvert : le thème sombre par défaut s'applique */
export function entrerEspace(dedans: boolean) {
  if (dedans) document.documentElement.dataset.npEspace = '1';
  else delete document.documentElement.dataset.npEspace;
  appliquerTheme();
}
