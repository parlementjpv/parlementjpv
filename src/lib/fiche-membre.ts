import type { SupabaseClient } from '@supabase/supabase-js';
import { badges } from './badges';

// Fiche membre complète : un clic sur un nom (Membres & rôles, Adhésions) ouvre le dossier du membre dans un panneau latéral.
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const date = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const teinte = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const STAT: Record<string, string> = { present: 'Présent·e', absent: 'Absent·e', excuse: 'Excusé·e', nouvelle: 'Nouvelle', en_cours: 'En cours', acceptee: 'Acceptée', refusee: 'Refusée', a_faire: 'À faire', fait: 'Fait', proposee: 'Proposée', retenue: 'Retenue', debattue: 'Débattue', rejetee: 'Rejetée', oui: 'Inscrit·e', non: 'Ne vient pas', peut_etre: 'Peut-être' };

export function initFicheMembre(sb: SupabaseClient) {
  const voile = document.createElement('div'); voile.className = 'fm-voile'; voile.hidden = true;
  const tiroir = document.createElement('aside'); tiroir.className = 'fm'; tiroir.setAttribute('role', 'dialog'); tiroir.setAttribute('aria-modal', 'true'); tiroir.setAttribute('aria-label', 'Fiche membre'); tiroir.hidden = true;
  document.body.append(voile, tiroir);
  let dernierFocus: HTMLElement | null = null;
  const fermer = () => { tiroir.classList.remove('in'); voile.classList.remove('in'); setTimeout(() => { tiroir.hidden = true; voile.hidden = true; }, 250); document.body.style.overflow = ''; dernierFocus?.focus(); };
  voile.addEventListener('click', fermer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !tiroir.hidden) fermer(); });

  async function ouvrir(uid: string) {
    dernierFocus = document.activeElement as HTMLElement;
    tiroir.hidden = false; voile.hidden = false; document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => { tiroir.classList.add('in'); voile.classList.add('in'); });
    tiroir.innerHTML = '<div class="fm-tete"><p>Chargement du dossier…</p></div>';
    const [{ data: f, error }, { data: po }] = await Promise.all([sb.rpc('fiche_membre', { p_user: uid }), sb.rpc('profil_orateur', { p_user: uid })]);
    if (error || !f) { tiroir.innerHTML = `<div class="fm-tete"><button class="fm-x" type="button" aria-label="Fermer">×</button><p>${esc(error?.message || 'Fiche introuvable.')}</p></div>`; tiroir.querySelector('.fm-x')!.addEventListener('click', fermer); return; }
    const m: any = f; const nom = `${m.prenom} ${m.nom}`;
    const ini = (m.prenom[0] + (m.nom?.[0] || '')).toUpperCase();
    const pres = m.presences as any[]; const nP = pres.filter((x) => x.statut === 'present').length, nA = pres.filter((x) => x.statut === 'absent').length, nE = pres.filter((x) => x.statut === 'excuse').length;
    const bs = po ? badges({ ...(po as any), poste: m.poste, role: m.role } as any) : []; const obtenus = bs.filter((b) => b.obtenu);
    const chip = (t: string, c = '') => `<span class="fm-chip ${c}">${esc(t)}</span>`;
    const liste = (titre: string, items: any[], ligne: (x: any) => string, vide: string) => `<section class="fm-sec"><h3>${titre} <span>${items.length}</span></h3>${items.length ? `<ul>${items.map((x) => `<li>${ligne(x)}</li>`).join('')}</ul>` : `<p class="fm-vide">${vide}</p>`}</section>`;
    const eng = m.engagement ? (m.engagement.statut === 'signe' ? chip(`Engagement signé le ${date(m.engagement.signe_at)}`, 'ok') : chip('Engagement à signer', 'att')) : (m.role !== 'membre' && m.id !== 'd2353e1e-dc9d-4d1f-a182-837a9ac48537' ? chip('Sans engagement') : m.id === 'd2353e1e-dc9d-4d1f-a182-837a9ac48537' ? chip('Fondateur', 'r') : '');
    tiroir.innerHTML = `
      <div class="fm-tete">
        <button class="fm-x" type="button" aria-label="Fermer la fiche">×</button>
        <span class="fm-av" style="--h:${teinte(nom)}">${esc(ini)}</span>
        <div><h2>${esc(nom)}</h2><p>${esc(m.classe || 'Classe non renseignée')} · membre depuis le ${date(m.adhesion?.date || m.compte_cree)}</p>
        <div class="fm-chips">${m.poste ? chip(m.poste, 'r') : ''}${m.role !== 'membre' ? chip(m.role === 'admin' ? 'Administrateur' : 'Bureau') : chip('Membre')}${m.banni ? chip('Suspendu', 'att') : ''}${eng}</div></div>
      </div>
      <div class="fm-corps">
        <div class="fm-chiffres">
          <div><strong>${nP}</strong><span>séance${nP > 1 ? 's' : ''}</span></div>
          <div class="${nA >= 3 ? 'alerte' : ''}"><strong>${nA}</strong><span>absence${nA > 1 ? 's' : ''}</span></div>
          <div><strong>${nE}</strong><span>excusé${nE > 1 ? 's' : ''}</span></div>
          <div><strong>${m.elections_votees}<small>/${m.elections_total}</small></strong><span>élections</span></div>
          <div><strong>${m.sondages_repondus}<small>/${m.sondages_total}</small></strong><span>sondages</span></div>
          <div><strong>${m.sorties}</strong><span>sortie${m.sorties > 1 ? 's' : ''}</span></div>
        </div>
        ${m.email || m.adhesion?.telephone ? `<section class="fm-sec"><h3>Contact</h3><p>${m.email ? `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : ''}${m.adhesion?.telephone ? ` · <a href="tel:${esc(m.adhesion.telephone)}">${esc(m.adhesion.telephone)}</a>` : ''}</p></section>` : ''}
        <section class="fm-sec"><h3>Badges <span>${obtenus.length}/${bs.length}</span></h3>${obtenus.length ? `<div class="fm-badges">${obtenus.map((b) => `<span title="${esc(b.desc)}">${esc(b.nom)}</span>`).join('')}</div>` : '<p class="fm-vide">Aucun badge pour le moment.</p>'}</section>
        ${m.adhesion?.interets?.length ? `<section class="fm-sec"><h3>Centres d'intérêt</h3><div class="fm-badges fm-int">${(m.adhesion.interets as string[]).map((i) => `<span>${esc(i)}</span>`).join('')}</div></section>` : ''}
        ${liste('Prochaines séances', m.inscriptions_a_venir, (x) => `<strong>${esc(x.titre)}</strong><em>${date(x.date)} · ${esc(STAT[x.reponse] || x.reponse)}${x.camp ? ` · camp ${esc(x.camp)}` : ''}</em>`, 'Aucune inscription à venir.')}
        ${liste('Présences', pres.slice(0, 12), (x) => `<i class="fm-pt ${x.statut}"></i><strong>${esc(x.titre)}</strong><em>${date(x.date)} · ${esc(STAT[x.statut] || x.statut)}${x.camp ? ` · ${esc(x.camp)}` : ''}</em>`, "Aucune séance pointée à l'appel.")}
        ${liste('Candidatures', m.candidatures, (x) => `<strong>${esc(x.poste || 'Candidature')}</strong><em>${date(x.date)} · ${esc(STAT[x.statut] || x.statut)}</em>`, 'Aucune candidature.')}
        ${liste('Motions proposées', m.motions, (x) => `<strong>${esc(x.texte)}</strong><em>${date(x.date)} · ${esc(STAT[x.statut] || x.statut)}</em>`, 'Aucune motion proposée.')}
        ${m.role !== 'membre' || m.taches.length ? liste('Tâches du bureau', m.taches, (x) => `<strong>${esc(x.titre)}</strong><em>${esc(STAT[x.statut] || x.statut)}${x.echeance ? ` · avant le ${date(x.echeance)}` : ''}</em>`, 'Aucune tâche attribuée.') : ''}
        ${m.adhesion?.message ? `<section class="fm-sec"><h3>Message à l'inscription</h3><blockquote>${esc(m.adhesion.message)}</blockquote></section>` : ''}
        <p class="fm-pied"><a href="/profil?u=${m.id}">Voir son profil d'orateur</a></p>
      </div>`;
    tiroir.querySelector('.fm-x')!.addEventListener('click', fermer);
    (tiroir.querySelector('.fm-x') as HTMLElement).focus();
  }

  // Un clic sur un nom des tableaux Membres & Adhésions
  document.addEventListener('click', (e) => {
    const cible = (e.target as HTMLElement).closest('#memTable tbody td:first-child strong, #adhTable tbody td:nth-child(2) strong') as HTMLElement | null;
    const tr = cible?.closest('tr[data-uid]') as HTMLElement | null;
    if (tr) { e.preventDefault(); ouvrir(tr.dataset.uid!); }
  });
  return { ouvrir };
}
