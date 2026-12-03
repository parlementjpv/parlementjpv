import type { SupabaseClient } from '@supabase/supabase-js';
import { api } from './newsletter';

// Passation de fin d'année (admins) : archive complète, rôles du bureau retirés, candidatures ouvertes, élection préparée.
export function initPassation(sb: SupabaseClient, moi: string) {
  const $ = (id: string) => document.getElementById(id)!;
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
  const FONDATEUR = 'd2353e1e-dc9d-4d1f-a182-837a9ac48537';
  const now = new Date(); const an = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  ($('psAnnee') as HTMLInputElement).value = `${an + 1}-${an + 2}`;
  let charge = false;
  const charger = async () => {
    const { data } = await sb.from('profiles').select('id, prenom, nom, role, poste').in('role', ['bureau', 'admin']).order('prenom');
    $('psGarder').innerHTML = (data || []).map((p) => {
      const fixe = p.id === moi || p.id === FONDATEUR;
      return `<label class="ps-p${fixe ? ' fixe' : ''}"><input type="checkbox" value="${p.id}" ${fixe ? 'checked disabled' : ''} /> <strong>${esc(p.prenom)} ${esc(p.nom)}</strong> <span class="muted small">${esc(p.poste || (p.role === 'admin' ? 'Administrateur' : 'Bureau'))}${fixe ? ' · garde son accès' : ''}</span></label>`;
    }).join('') || '<p class="muted small">Personne au bureau.</p>';
  };
  document.querySelector('.bu-tile[data-tab="passation"]')?.addEventListener('click', () => { if (!charge) { charge = true; charger(); } });
  if (location.hash === '#passation') { charge = true; charger(); }

  ($('psForm') as HTMLFormElement).addEventListener('submit', async (e) => {
    e.preventDefault();
    const annee = ($('psAnnee') as HTMLInputElement).value.trim();
    if (($('psConf') as HTMLInputElement).value.trim().toUpperCase() !== "FIN D'ANNÉE" && ($('psConf') as HTMLInputElement).value.trim().toUpperCase() !== "FIN D'ANNEE") { alert("Pour confirmer, écris exactement FIN D'ANNÉE."); return; }
    const garder = [...document.querySelectorAll<HTMLInputElement>('#psGarder input:checked:not(:disabled)')].map((i) => i.value);
    const partants = document.querySelectorAll('#psGarder input:not(:checked)').length;
    if (!confirm(`Lancer la passation pour ${annee} ?\n\n• ${partants} membre(s) du bureau redeviendront membres\n• les candidatures ${annee} seront ouvertes\n• une élection sera préparée en brouillon`)) return;
    const btn = $('psGo') as HTMLButtonElement; btn.disabled = true; btn.textContent = 'Passation en cours…';
    const suivi = $('psSuivi'); suivi.hidden = false; suivi.innerHTML = '';
    const etape = (t: string) => { const li = document.createElement('li'); li.textContent = t; suivi.appendChild(li); return li; };
    try {
      if (($('psArchive') as HTMLInputElement).checked) {
        const li = etape("Envoi de l'archive complète…");
        const tok = (await sb.auth.getSession()).data.session?.access_token;
        const r = await fetch(api('/api/archive-pdf'), { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ complet: true }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.ok) throw new Error(d.error || "L'archive n'a pas pu partir : passation arrêtée, rien n'a été modifié.");
        li.textContent = "Archive complète en préparation : elle arrive à l'adresse du Parlement d'ici quelques minutes ✓";
      }
      const li2 = etape('Libération du bureau, candidatures, élection…');
      const { data, error } = await sb.rpc('passation_fin_annee', { p_garder: garder, p_annee: annee });
      if (error) throw new Error(error.message);
      li2.textContent = `${(data as any).retires} rôle(s) du bureau retiré(s), candidatures ${annee} ouvertes, élection préparée en brouillon ✓`;
      alert(`Passation terminée. Pense à compléter l'élection (candidats et dates) dans Élections avant de l'ouvrir.`);
      charger();
    } catch (err) { alert((err as Error).message); }
    finally { btn.disabled = false; btn.textContent = 'Lancer la passation'; ($('psConf') as HTMLInputElement).value = ''; }
  });
}
