import postes from '../data/postes.json';
import { getSupabase, supabaseConfigured } from './supabase';

/** Titres des postes du bureau (src/data/postes.json). */
export const TITRES_POSTES = (postes as { titre: string }[]).map((p) => p.titre);

/** Postes encore libres, à partir de la liste renvoyée par la RPC publique `bureau_public`. */
export function postesLibres(bureau: { poste?: string | null }[]): string[] {
  const pris = new Set(bureau.map((x) => x.poste));
  return TITRES_POSTES.filter((t) => !pris.has(t));
}

/** Interroge `bureau_public` : liste des postes libres, ou null si l'information n'est pas disponible. */
export async function chargerPostesLibres(): Promise<string[] | null> {
  if (!supabaseConfigured) return null;
  try {
    const { data, error } = await getSupabase().rpc('bureau_public');
    if (error || !Array.isArray(data)) return null;
    return postesLibres(data);
  } catch {
    return null;
  }
}

const CLE = 'jpv_postes_libres';

/** Masque (ou réaffiche) tout ce qui invite à candidater au bureau : liens marqués data-si-postes-libres. */
function appliquer(libres: boolean) {
  document.documentElement.classList.toggle('bureau-complet', !libres);
}

/** Dernier état connu appliqué tout de suite (pas de « flash »), puis mis à jour après la réponse du serveur. */
export function initPostesLibres() {
  try { if (localStorage.getItem(CLE) === '0') appliquer(false); } catch { /* stockage indisponible */ }
  chargerPostesLibres().then((libres) => {
    if (!libres) return; // aucune info : on garde l'état actuel (lien visible par défaut)
    const ok = libres.length > 0;
    appliquer(ok);
    try { localStorage.setItem(CLE, ok ? '1' : '0'); } catch { /* stockage indisponible */ }
  });
}
