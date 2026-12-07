import { useEffect, useState } from 'react';
import { estSombre } from './theme';

/** Vrai quand le thème sombre est affiché (suit les changements) */
export function useSombre(): boolean {
  const [s, setS] = useState(() => estSombre());
  useEffect(() => {
    const f = () => setS(document.documentElement.classList.contains('np-sombre'));
    window.addEventListener('np-theme', f);
    return () => window.removeEventListener('np-theme', f);
  }, []);
  return s;
}
