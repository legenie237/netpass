// Petits outils communs à la nouvelle interface Netpass 2027
export class ApiError extends Error {
  code: string;
  status: number;
  data: any;
  constructor(message: string, code: string, status: number, data: any) {
    super(message);
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

export async function api<T = any>(url: string, opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: { Accept: 'application/json', ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('Pas de connexion internet. Vérifiez votre réseau puis réessayez.', 'network', 0, null);
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) throw new ApiError(data?.error || 'Une erreur est survenue. Réessayez.', data?.code || 'error', res.status, data);
  return data as T;
}

export const fcfa = (n: number | null | undefined) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR').replace(/ | /g, ' ')} F`;

export function heure(sec: number | null | undefined): string {
  if (!sec) return '';
  const d = new Date(sec * 1000);
  const now = new Date();
  const hh = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return hh;
  const hier = new Date(now.getTime() - 86400000);
  if (d.toDateString() === hier.toDateString()) return `hier, ${hh}`;
  return `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}, ${hh}`;
}

export function octets(b: number | null | undefined): string {
  if (b === null || b === undefined) return 'Illimité';
  if (b >= 1e9) return `${(b / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go`;
  return `${Math.round(b / 1e6)} Mo`;
}

export function duree(v: number, unit: string): string {
  const u = String(unit || '').replace(/s$/, '');
  const pl = v > 1 ? 's' : '';
  if (u === 'hour') return `${v} h`;
  if (u === 'day') return `${v} jour${pl}`;
  if (u === 'week') return `${v} semaine${pl}`;
  if (u === 'month') return `${v} mois`;
  if (u === 'minute') return `${v} min`;
  return `${v} ${unit}`;
}

export async function copier(texte: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch {
    return false;
  }
}

// Liens de l'application (mise à jour du 15/12). Adresses Netpass : le site redirige vers le bon fichier.
export const APPLIS = [
  { nom: 'Android', detail: 'Téléphone Android 8+', chemin: '/api/v1/app/android2.apk', fichier: 'Netpass.apk' },
  { nom: 'Windows', detail: 'Ordinateur Windows 10 / 11', chemin: '/api/v1/app/windows2.exe', fichier: 'Netpass.exe' },
  { nom: 'Linux', detail: 'Ubuntu / Debian (.deb)', chemin: '/api/v1/app/linux-amd64.deb', fichier: 'Netpass-linux-amd64.deb' },
] as const;

// Appli Netpass (APK faite avec PWABuilder), servie par Nginx sur /netpass.apk
export const APPLI_NETPASS = { chemin: '/netpass.apk', fichier: 'Netpass.apk' } as const;

export const texteApplis = () =>
  `\n\nInstallez l'application :\n${APPLIS.map((a) => `${a.nom} : ${window.location.origin}${a.chemin}`).join('\n')}`;

export const lienWhatsApp = (texte: string, tel?: string) =>
  `https://wa.me/${tel ? tel.replace(/\D/g, '').replace(/^(?=6\d{8}$)/, '237') : ''}?text=${encodeURIComponent(texte)}`;
