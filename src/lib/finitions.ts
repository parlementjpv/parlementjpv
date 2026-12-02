// Finitions de l'espace bureau :
//  1. « coup de marteau » : bandeau qui glisse en bas de l'écran à la place des alertes du navigateur ;
//  2. états vides illustrés, avec un bouton vers le formulaire de la rubrique ;
//  3. initiales colorées devant les noms ;
//  4. tableaux homogènes, triables par colonne.
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/* ——— 1. Bandeaux ——— */
const MARTEAU = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 3.5l6 6M11 7l6 6M12.8 5.2l6 6-3.6 3.6-6-6zM10.4 10.4L3 17.8 6.2 21l7.4-7.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 22h9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ATTENTION = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 18v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
export function bandeau(message: string, genre?: 'ok' | 'erreur') {
  const txt = String(message ?? '');
  const erreur = genre ? genre === 'erreur' : /impossible|erreur|échou|n'a pas pu|n’a pas pu|expir|invalide|réservé|coche |manquant|connexion au serveur|introuvable|non autoris|refusé par|n'est pas|ne peut/i.test(txt);
  const titre = erreur ? 'Attention' : /envoy|parti/i.test(txt) ? 'Envoyé' : /supprim/i.test(txt) ? 'Supprimé' : /enregistr|sauvegard/i.test(txt) ? 'Enregistré' : 'Adopté';
  let pile = document.getElementById('fnPile');
  if (!pile) { pile = document.createElement('div'); pile.id = 'fnPile'; pile.setAttribute('aria-live', 'polite'); document.body.appendChild(pile); }
  const el = document.createElement('div'); el.className = `fn-toast${erreur ? ' err' : ''}`; el.setAttribute('role', erreur ? 'alert' : 'status');
  el.innerHTML = `<span class="fn-ic">${erreur ? ATTENTION : MARTEAU}</span><div><strong>${titre}</strong><p>${esc(txt).replace(/\n+/g, '<br>')}</p></div><button type="button" aria-label="Fermer">×</button>`;
  const fermer = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.querySelector('button')!.addEventListener('click', fermer);
  pile.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(fermer, Math.min(14000, 4500 + txt.length * 45));
}

/* ——— 2. États vides ——— */
const DESSIN = '<svg viewBox="0 0 120 70" aria-hidden="true" class="fn-dessin"><path d="M10 62h100" /><path d="M24 62c0-20 16-36 36-36s36 16 36 36" /><path d="M36 62c0-13 11-24 24-24s24 11 24 24" /><path d="M48 62c0-6.6 5.4-12 12-12s12 5.4 12 12" /><rect x="52" y="10" width="16" height="10" rx="1" /><path d="M60 20v6" /></svg>';
const VIDE = /^(aucun|aucune|rien|pas encore|personne\b(?! —)|tout le monde a répondu)/i;
function habillerVides(racine: ParentNode) {
  racine.querySelectorAll<HTMLElement>('.panel p, .panel td, .panel li, .panel div.small, .panel span.small').forEach((el) => {
    if (el.dataset.fnVide || el.children.length > 1 || el.closest('select, option, .fn-vide, .sd-part, .tdb, label, .tk, .msg')) return;
    if (el.tagName === 'TD' && (el as HTMLTableCellElement).colSpan < 2) return;
    const t = (el.textContent || '').trim();
    if (!t || t.length > 140 || !VIDE.test(t)) return;
    if (el.children.length === 1 && el.children[0].tagName !== 'EM' && el.children[0].tagName !== 'SPAN') return;
    el.dataset.fnVide = '1';
    // Le bouton vise d'abord le champ du même bloc (ex. la zone de message de la discussion), sinon le formulaire de la rubrique
    const SEL = 'input:not([type=hidden]):not([type=checkbox]):not([type=search]):not([type=file]), textarea';
    const bloc = el.closest('.card, section, .grid > div');
    const champs = (r: ParentNode | null | undefined) => [...(r?.querySelectorAll<HTMLElement>(SEL) || [])].filter((c) => !el.contains(c));
    const champ = champs(bloc)[0] || champs(el.closest('.panel')?.querySelector('form'))[0];
    const libelle = /message|écri/i.test(((champ as HTMLInputElement)?.placeholder || '') + ' ' + t) ? 'Écrire un message' : 'Créer maintenant';
    el.innerHTML = `<div class="fn-vide">${DESSIN}<p>${esc(t)}</p>${champ ? `<button type="button" class="btn btn-outline btn-sm fn-vide-b">${libelle}</button>` : ''}</div>`;
    el.querySelector('.fn-vide-b')?.addEventListener('click', () => { champ!.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => champ!.focus(), 350); });
  });
}

/* ——— 3. Avatars ——— */
const CIBLES = ['#memTable tbody td:first-child > strong:first-child', '#adhTable tbody td:nth-child(2) > strong:first-child', '#candTable tbody td:nth-child(2) strong:first-child', '#archTable tbody td:nth-child(2) strong:first-child', '#msgTable tbody td:nth-child(2)', '#etDetailT tbody td:first-child', '.msg > b', '.tk > .small.muted', '.ru-tk > .small'];
const teinte = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
function avatars(racine: ParentNode) {
  racine.querySelectorAll<HTMLElement>(CIBLES.join(',')).forEach((el) => {
    if (el.querySelector(':scope > .fn-av')) return;
    const brut = (el.childNodes[0]?.textContent || '').split('·')[0].trim();
    if (!brut || /^personne$/i.test(brut) || brut.length > 60) return;
    const mots = brut.replace(/[^\p{L}\s'-]/gu, ' ').split(/\s+/).filter(Boolean); if (!mots.length) return;
    const ini = (mots[0][0] + (mots[1]?.[0] || '')).toUpperCase();
    const av = document.createElement('span'); av.className = 'fn-av'; av.textContent = ini; av.style.setProperty('--h', String(teinte(brut))); av.setAttribute('aria-hidden', 'true');
    el.prepend(av); el.classList.add('fn-avec-av');
  });
}

/* ——— 4. Tableaux triables ——— */
const valeur = (td: Element | undefined) => {
  const t = (td?.textContent || '').trim();
  const d = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (d) return new Date(+(d[3].length === 2 ? '20' + d[3] : d[3]), +d[2] - 1, +d[1]).getTime();
  const n = t.replace(/\s/g, '').replace(',', '.'); if (/^-?\d+(\.\d+)?%?$/.test(n)) return parseFloat(n);
  return t.toLowerCase();
};
function trier(th: HTMLTableCellElement) {
  const table = th.closest('table')!, tbody = table.tBodies[0]; if (!tbody) return;
  const i = [...th.parentElement!.children].indexOf(th);
  const sens = th.dataset.tri === 'asc' ? 'desc' : 'asc';
  table.querySelectorAll('th[data-tri]').forEach((x) => delete (x as HTMLElement).dataset.tri);
  th.dataset.tri = sens;
  const lignes = [...tbody.rows];
  lignes.sort((a, b) => { const x = valeur(a.cells[i]), y = valeur(b.cells[i]); const r = x < y ? -1 : x > y ? 1 : 0; return sens === 'asc' ? r : -r; });
  lignes.forEach((l) => tbody.appendChild(l));
}
function preparerTableaux(racine: ParentNode) {
  racine.querySelectorAll<HTMLTableCellElement>('.panel table.table thead th').forEach((th) => {
    if (th.dataset.fnTri || !(th.textContent || '').trim()) return;
    th.dataset.fnTri = '1'; th.tabIndex = 0; th.setAttribute('role', 'button'); th.title = 'Trier';
  });
}

export function initFinitions() {
  // Les alertes du navigateur deviennent des bandeaux (les confirmations restent des boîtes de dialogue)
  window.alert = (m?: any) => bandeau(String(m ?? ''));
  document.addEventListener('click', (e) => { const th = (e.target as HTMLElement).closest('.panel table.table thead th[data-fn-tri]') as HTMLTableCellElement | null; if (th) trier(th); });
  document.addEventListener('keydown', (e) => { const th = (e.target as HTMLElement).closest?.('th[data-fn-tri]') as HTMLTableCellElement | null; if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); trier(th); } });
  const passer = () => { const r = document.getElementById('buMain') || document; habillerVides(r); avatars(r); preparerTableaux(r); };
  let t: any; const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(passer, 60); });
  const go = () => { const r = document.getElementById('buMain'); if (r) { obs.observe(r, { childList: true, subtree: true }); passer(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
}
