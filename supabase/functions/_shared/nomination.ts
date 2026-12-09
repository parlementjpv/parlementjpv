import postes from './postes.json' with { type: 'json' };
import { FONDATEUR } from './lib.ts';
import { creerEngagement } from './engagement.ts';

/** Titres des postes du bureau (même liste que src/data/postes.json). */
export const POSTES: string[] = (postes as { titre: string }[]).map((p) => p.titre);

export type ResultatPoste =
  | { ok: true; ancien: string | null; role: string; engagement: boolean; prenom: string; nom: string }
  | { ok: false; status: number; error: string };

/**
 * Donne (ou retire, avec poste = null) un poste du bureau à un compte.
 * - Un poste n'a qu'un titulaire : l'ancien titulaire le perd automatiquement.
 * - Recevoir un poste donne accès à l'espace bureau : « membre » devient « bureau » (un admin reste admin).
 * - Nouveau poste : engagement à signer (email de nomination), sauf si l'on se nomme soi-même.
 * `cible` : rôle, suspension et poste actuels du compte, lus avant l'appel.
 */
export async function attribuerPoste(
  db: any,
  userId: string,
  poste: string | null,
  cible: { role: string; banni?: boolean | null; poste?: string | null },
  acteurId: string,
  parNom: string,
): Promise<ResultatPoste> {
  if (poste && !POSTES.includes(poste)) return { ok: false, status: 400, error: 'Poste invalide.' };
  if (poste && cible.banni) return { ok: false, status: 400, error: 'Un compte suspendu ne peut pas recevoir de poste.' };
  let ancien: string | null = null;
  if (poste) {
    const { data: prev } = await db.from('profiles').select('id, prenom, nom').eq('poste', poste).neq('id', userId).maybeSingle();
    if (prev) { ancien = `${prev.prenom} ${prev.nom}`; await db.from('profiles').update({ poste: null }).eq('id', prev.id); }
  }
  const maj: Record<string, unknown> = { poste };
  // Le compte fondateur garde toujours son rôle (admin)
  if (poste && cible.role === 'membre' && userId !== FONDATEUR) maj.role = 'bureau';
  const { error } = await db.from('profiles').update(maj).eq('id', userId);
  if (error) return { ok: false, status: 500, error: error.message };
  const role = (maj.role as string | undefined) ?? cible.role;
  const { data: qn } = await db.from('profiles').select('prenom, nom').eq('id', userId).maybeSingle();
  let engagement = false;
  if (poste && poste !== cible.poste && userId !== acteurId) engagement = await creerEngagement(db, userId, role, poste, parNom);
  return { ok: true, ancien, role, engagement, prenom: qn?.prenom ?? '', nom: qn?.nom ?? '' };
}
