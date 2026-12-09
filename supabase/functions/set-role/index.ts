import { admin, json, userFromRequest, cors, readJson, sendMail, layout, esc, FROM, journal , FONDATEUR } from '../_shared/lib.ts';
import { creerEngagement } from '../_shared/engagement.ts';
import { attribuerPoste } from '../_shared/nomination.ts';

/** Rôle d'accès (membre / bureau / admin) et poste au bureau (Président·e…). Réservé aux admins. */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'Méthode non autorisée' });
  const me = await userFromRequest(req);
  if (!me) return json(req, 401, { error: 'Ta session a expiré : recharge la page puis réessaie.' });
  if (me.profile?.role !== 'admin') return json(req, 403, { error: 'Réservé aux administrateurs.' });
  const b = await readJson(req); if (!b?.userId) return json(req, 400, { error: 'Requête invalide' });
  const db = admin();
  if (b.userId === FONDATEUR && (b.action === 'demettre' || ('role' in b && b.role !== 'admin'))) return json(req, 403, { error: "Ce compte est l'administrateur fondateur du site : il reste administrateur." });
  const { data: cible } = await db.from('profiles').select('role, banni, poste').eq('id', b.userId).maybeSingle();
  const parNom = [me.profile?.prenom, me.profile?.nom].filter(Boolean).join(' ');
  if (!cible) return json(req, 404, { error: 'Compte introuvable.' });

  // Démettre quelqu'un de ses fonctions : plus de poste, plus d'accès bureau, prévenu par email
  if (b.action === 'demettre') {
    if (b.userId === me.user.id) return json(req, 400, { error: 'Tu ne peux pas te démettre toi-même.' });
    const { data: p } = await db.from('profiles').select('prenom, poste, role').eq('id', b.userId).maybeSingle();
    if (!p || (p.role === 'membre' && !p.poste)) return json(req, 400, { error: "Cette personne n'a aucune fonction." });
    const { error } = await db.from('profiles').update({ role: 'membre', poste: null }).eq('id', b.userId);
    if (error) return json(req, 500, { error: error.message });
    await db.from('engagements_bureau').update({ statut: 'annule' }).eq('user_id', b.userId).eq('statut', 'en_attente');
    const { data: adh } = await db.from('adhesions').select('email').eq('user_id', b.userId).maybeSingle();
    if (adh?.email) {
      try {
        await sendMail({ from: FROM, to: adh.email, subject: 'Fin de tes fonctions au bureau du Parlement JPV',
          html: layout({ title: `${p.prenom}, tes fonctions au bureau prennent fin`, body:
            `<p>L'administrateur du Parlement JPV a mis fin à tes fonctions${p.poste ? ` de <strong>${esc(p.poste)}</strong>` : ' au bureau'}. Tu n'as plus accès à l'espace bureau.</p>
             <p>Tu restes membre de l'instance : tu peux toujours participer aux séances, proposer des motions et voter.</p>
             ${b.motif ? `<p style="border-left:4px solid #d62839;padding-left:12px;white-space:pre-wrap;">${esc(String(b.motif).slice(0, 1000))}</p>` : ''}
             <p style="color:#555;font-size:14px;">Le bureau du Parlement JPV</p>` }) });
      } catch (err) { console.error(err); }
    }
    await journal(me.user.id, 'Membres', `a démis ${p.prenom} de ses fonctions${p.poste ? ` (${p.poste})` : ''}`);
    return json(req, 200, { ok: true, demis: true });
  }

  if ('poste' in b) {
    const poste = b.poste || null;
    // Un seul titulaire par poste, accès bureau, engagement à signer (email de nomination) : voir _shared/nomination.ts
    const r = await attribuerPoste(db, b.userId, poste, cible, me.user.id, parNom);
    if (!r.ok) return json(req, r.status, { error: r.error });
    await journal(me.user.id, 'Membres', poste ? `a nommé ${r.prenom} ${r.nom} ${poste}${r.ancien ? ` (à la place de ${r.ancien})` : ''}` : `a retiré le poste de ${r.prenom} ${r.nom}`);
    return json(req, 200, { ok: true, ancien: r.ancien, role: r.role, engagement: r.engagement });
  }

  if (!['membre', 'bureau', 'admin'].includes(b.role)) return json(req, 400, { error: 'Rôle invalide.' });
  if (b.userId === me.user.id && b.role !== 'admin') return json(req, 400, { error: 'Tu ne peux pas retirer ton propre rôle admin.' });
  const { error } = await db.from('profiles').update({ role: b.role, ...(b.role === 'membre' ? { poste: null } : {}) }).eq('id', b.userId);
  if (error) return json(req, 500, { error: error.message });
  // Accès au bureau (ou passage admin) : engagement à signer ; retour à « membre » : engagement en attente annulé
  let engagement = false;
  if (b.role === 'membre') await db.from('engagements_bureau').update({ statut: 'annule' }).eq('user_id', b.userId).eq('statut', 'en_attente');
  else if (b.role !== cible.role && b.userId !== me.user.id) engagement = await creerEngagement(db, b.userId, b.role, cible.poste, parNom);
  const { data: qr } = await db.from('profiles').select('prenom, nom').eq('id', b.userId).maybeSingle();
  await journal(me.user.id, 'Membres', `a donné le rôle « ${b.role} » à ${qr?.prenom} ${qr?.nom}${engagement ? ' (engagement envoyé)' : ''}`);
  return json(req, 200, { ok: true, engagement });
});
