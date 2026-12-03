import type { SupabaseClient } from '@supabase/supabase-js';

// « La salle » : habillage de l'espace bureau.
//  - l'hémicycle des membres (un siège par adhérent, le bureau en rouge) ;
//  - « Les commissions » : plan de toutes les rubriques, construit depuis le menu existant (#buMenu) ;
//  - le bandeau des commissions quand une rubrique est ouverte.
// Les rubriques s'ouvrent toujours en cliquant la tuile d'origine : aucune fonctionnalité ne change.
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const sans = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const titreDe = (t: HTMLElement) => t.querySelector('.bu-tile-t')!.childNodes[0].textContent!.trim();

/** Sièges d'hémicycle : rangées concentriques, sièges répartis selon la longueur de chaque arc, triés de gauche à droite. */
function sieges(n: number) {
  // Nombre de rangées choisi pour que l'écart entre sièges d'une rangée ≈ l'écart entre rangées (hémicycle compact)
  const r0 = 0.45, r1 = 1;
  let rangs = 2, meilleur = Infinity;
  for (let k = 2; k <= 12; k++) { const pas = (r1 - r0) / (k - 1); const somme = Array.from({ length: k }, (_, i) => r0 + pas * i).reduce((a, r) => a + r, 0); const ecart = Math.abs((Math.PI * somme) / Math.max(1, n - k) - pas); if (ecart < meilleur) { meilleur = ecart; rangs = k; } }
  const pas = (r1 - r0) / (rangs - 1), rayons = Array.from({ length: rangs }, (_, i) => r0 + pas * i);
  const total = rayons.reduce((a, r) => a + r, 0);
  const parRang = rayons.map((r) => Math.max(1, Math.round((n * r) / total)));
  let diff = n - parRang.reduce((a, b) => a + b, 0); for (let i = rangs - 1; diff !== 0; i = (i - 1 + rangs) % rangs) { if (parRang[i] + Math.sign(diff) >= 1) { parRang[i] += Math.sign(diff); diff -= Math.sign(diff); } }
  const pts: { x: number; y: number; a: number }[] = [];
  rayons.forEach((r, i) => { const k = parRang[i]; for (let j = 0; j < k; j++) { const a = Math.PI - (k === 1 ? Math.PI / 2 : (Math.PI * j) / (k - 1)); pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, a }); } });
  const arcMin = Math.min(...rayons.map((r, i) => (parRang[i] > 1 ? (Math.PI * r) / (parRang[i] - 1) : 9)));
  return { pts: pts.sort((p, q) => q.a - p.a), rayon: Math.min(pas, arcMin) * 0.42 };
}

export function dessinerHemicycle(el: HTMLElement, membres: number, bureau: number, noms: string[] = [], moi?: { bureau: boolean; rang: number } | null) {
  if (!membres) { el.innerHTML = ''; return; }
  const { pts, rayon } = sieges(membres);
  // Le bureau siège au centre de l'hémicycle
  const ordre = pts.map((p, i) => ({ p, i, d: Math.abs(p.a - Math.PI / 2) + (1 - Math.hypot(p.x, p.y)) * 0.15 }));
  const centre = ordre.sort((a, b) => a.d - b.d).slice(0, bureau).map((o) => o.i);
  const auBureau = new Set(centre);
  const nomDe = new Map<number, string>(); [...centre].sort((a, b) => pts[b].a - pts[a].a).forEach((i, k) => nomDe.set(i, noms[k] || 'Membre du bureau'));
  // « Ta place » : n-ième siège du bureau (au centre) ou n-ième siège des membres, de gauche à droite
  let maPlace = -1;
  if (moi?.rang) { const liste = pts.map((_, i) => i).filter((i) => auBureau.has(i) === moi.bureau); maPlace = liste[Math.min(moi.rang, liste.length) - 1] ?? -1; if (maPlace >= 0 && !nomDe.has(maPlace)) nomDe.set(maPlace, 'Ta place'); else if (maPlace >= 0) nomDe.set(maPlace, 'Ta place'); }
  const W = 2.25, H = 1.16;
  el.innerHTML = `<svg viewBox="${-W / 2} ${-1.1} ${W} ${H}" role="img" aria-label="${membres} membres, dont ${bureau} au bureau">
    ${pts.map((p, i) => `<circle class="sl-siege${auBureau.has(i) ? ' b' : ''}${i === maPlace ? ' moi' : ''}" cx="${p.x.toFixed(4)}" cy="${(-p.y).toFixed(4)}" r="${rayon.toFixed(4)}" style="--i:${i}"${auBureau.has(i) || i === maPlace ? ` tabindex="0" data-nom="${esc(nomDe.get(i))}"` : ''}><title>${auBureau.has(i) || i === maPlace ? esc(nomDe.get(i)) : 'Membre'}</title></circle>`).join('')}
    <rect x="-0.16" y="-0.07" width="0.32" height="0.07" class="sl-perchoir"/></svg>`;
  requestAnimationFrame(() => el.classList.add('pret'));
  // Bulle au survol des sièges du bureau
  const bulle = (el.parentElement?.querySelector('.sl-bulle') || document.getElementById('slBulle')) as HTMLElement; if (!bulle) return;
  const montrer = (c: Element | null) => { if (!c || !(c as HTMLElement).dataset.nom) { bulle.hidden = true; return; } const r = c.getBoundingClientRect(), f = el.getBoundingClientRect();
    bulle.textContent = (c as HTMLElement).dataset.nom!; bulle.hidden = false; bulle.style.left = `${r.left - f.left + r.width / 2}px`; bulle.style.top = `${r.top - f.top}px`; };
  el.addEventListener('mouseover', (e) => montrer((e.target as Element).closest('.sl-siege.b, .sl-siege.moi')));
  el.addEventListener('mouseleave', () => montrer(null));
  el.addEventListener('focusin', (e) => montrer((e.target as Element).closest('.sl-siege.b, .sl-siege.moi')));
}

export async function initSalle(sb: SupabaseClient, prenom: string) {
  const app = document.getElementById('buApp')!;
  const groupes = [...document.querySelectorAll<HTMLElement>('#buMenu .bu-group')];
  const jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const h = new Date().getHours();
  document.getElementById('slSalut')!.innerHTML = `<span class="sl-date">Séance du ${esc(jour)}</span><span class="sl-bonjour">${h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour'} ${esc(prenom)}</span>`;

  // Séance du jour : le bandeau passe en rouge, avec le nombre de présents et l'accès direct à l'appel
  (async () => {
    const debut = new Date(); debut.setHours(0, 0, 0, 0); const fin = new Date(debut.getTime() + 86400000);
    const { data: ev } = await sb.from('events').select('id, title, starts_at, location').eq('published', true).is('annule_at', null).gte('starts_at', debut.toISOString()).lt('starts_at', fin.toISOString()).order('starts_at').limit(1).maybeSingle();
    if (!ev) return;
    // Le bandeau reste rouge jusqu'à 2 heures après le début de la séance, puis redevient bleu
    const finSeance = new Date(ev.starts_at).getTime() + 2 * 3600000;
    if (Date.now() >= finSeance) return;
    const salutNormal = document.getElementById('slSalut')!.innerHTML;
    const majPresents = async () => {
      if (Date.now() >= finSeance) { document.querySelector('.sl-hero')!.classList.remove('sl-live'); document.getElementById('slSalut')!.innerHTML = salutNormal; clearInterval(minuteur); return; }
      const { count } = await sb.from('presences').select('*', { count: 'exact', head: true }).eq('event_key', String(ev.id)).eq('statut', 'present');
      const enCours = Date.now() >= new Date(ev.starts_at).getTime() - 15 * 60000;
      const heure = new Date(ev.starts_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
      document.getElementById('slSalut')!.innerHTML = `<span class="sl-date">${enCours ? '<span class="sl-pulse"></span>Séance en cours' : `Séance aujourd'hui à ${heure}`}${ev.location ? ` · ${esc(ev.location)}` : ''}</span>
        <span class="sl-bonjour">${enCours ? `${count ?? 0} présent${(count ?? 0) > 1 ? 's' : ''}` : esc(prenom ? `Bonjour ${prenom}` : 'Bonjour')}</span>
        <span class="sl-live-t">${esc(ev.title)}</span><span><button type="button" class="sl-live-b" id="slAppel">${enCours ? "Faire l'appel" : "Préparer l'appel"}</button></span>`;
      document.getElementById('slAppel')!.addEventListener('click', () => ouvrir('appel'));
    };
    document.querySelector('.sl-hero')!.classList.add('sl-live');
    await majPresents();
    var minuteur = setInterval(() => { if (app.dataset.vue === 'accueil' || Date.now() >= finSeance) majPresents(); }, 30000);
  })().catch((e) => console.error(e));

  // Plan des commissions
  const plan = document.getElementById('slPlanGrille')!;
  const rendrePlan = () => {
    plan.innerHTML = groupes.filter((g) => !g.classList.contains('hidden')).map((g, gi) => `
      <section class="sl-com"><h3><span class="sl-com-n">${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][gi] || gi + 1}</span>${esc(g.querySelector('.bu-group-t')!.textContent)}</h3>
      <ul>${[...g.querySelectorAll<HTMLElement>('.bu-tile')].map((t) => { const c = t.querySelector('.bu-count')?.textContent?.trim();
        return `<li><button type="button" data-tab="${t.dataset.tab}" data-q="${esc(sans(t.textContent || ''))}"><span class="sl-r">${esc(titreDe(t))}</span>${c && c !== '–' && c !== '0' ? `<span class="sl-c">${esc(c)}</span>` : ''}<span class="sl-d">${esc(t.querySelector('.bu-tile-d')?.textContent || '')}</span></button></li>`; }).join('')}</ul></section>`).join('');
  };
  rendrePlan();
  // Les compteurs et le groupe Administration se remplissent après coup : on suit les changements du menu
  new MutationObserver(() => { clearTimeout((rendrePlan as any).t); (rendrePlan as any).t = setTimeout(() => { rendrePlan(); filtrer(); bandeau(); }, 120); })
    .observe(document.getElementById('buMenu')!, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  const ouvrir = (tab: string) => document.querySelector<HTMLButtonElement>(`#buMenu .bu-tile[data-tab="${tab}"]`)?.click();
  plan.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button[data-tab]') as HTMLButtonElement | null; if (b) ouvrir(b.dataset.tab!); });

  // Recherche
  const q = document.getElementById('slQ') as HTMLInputElement;
  const filtrer = () => {
    const t = sans(q.value.trim()); let n = 0;
    plan.querySelectorAll<HTMLElement>('.sl-com').forEach((c) => { let v = 0; c.querySelectorAll<HTMLElement>('li').forEach((li) => { const ok = !t || li.querySelector('button')!.dataset.q!.includes(t); li.hidden = !ok; if (ok) v++; }); c.hidden = !v; n += v; });
    document.getElementById('slRien')!.hidden = n > 0;
  };
  q.addEventListener('input', filtrer);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = plan.querySelector<HTMLButtonElement>('li:not([hidden]) button'); if (b) ouvrir(b.dataset.tab!); } });

  // Bandeau des commissions (rubrique ouverte)
  const band = document.getElementById('slBand')!;
  const bandeau = () => {
    const actif = document.querySelector<HTMLElement>('#buMenu .bu-tile.actif'); if (!actif) return;
    const ga = actif.closest('.bu-group');
    band.innerHTML = `<div class="sl-band-g"><button type="button" class="sl-salle" data-salle>La salle</button>${groupes.filter((g) => !g.classList.contains('hidden')).map((g) => { const t1 = g.querySelector<HTMLElement>('.bu-tile')!;
        return `<button type="button" data-tab="${t1.dataset.tab}" class="${g === ga ? 'on' : ''}">${esc(g.querySelector('.bu-group-t')!.textContent)}</button>`; }).join('')}</div>
      <div class="sl-band-r">${[...ga!.querySelectorAll<HTMLElement>('.bu-tile')].map((t) => `<button type="button" data-tab="${t.dataset.tab}" class="${t === actif ? 'on' : ''}">${esc(titreDe(t))}</button>`).join('')}</div>`;
    band.querySelector('.sl-band-r .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    const gi = groupes.filter((g) => !g.classList.contains('hidden')).indexOf(ga as HTMLElement);
    document.getElementById('buBar')!.dataset.com = `${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][gi] || ''}`;
    let eb = document.getElementById('slEyebrow'); if (!eb) { eb = document.createElement('span'); eb.id = 'slEyebrow'; eb.className = 'sl-eyebrow'; document.querySelector('#buBar .bu-titre')!.prepend(eb); }
    eb.textContent = `Commission ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][gi] || ''} · ${ga!.querySelector('.bu-group-t')!.textContent || ''}`;
  };
  band.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b) return; if (b.dataset.salle) document.getElementById('buHome')!.click(); else ouvrir(b.dataset.tab!); });
  new MutationObserver(() => { if (app.dataset.vue === 'rubrique') bandeau(); }).observe(app, { attributes: true, attributeFilter: ['data-vue'] });
  if (app.dataset.vue === 'rubrique') bandeau();

  // Hémicycle : adhérents, dont le bureau
  try {
    const [{ data: adh }, { data: bur }, { data: post }] = await Promise.all([sb.from('adhesions').select('user_id'), sb.rpc('bureau_membres'), sb.from('profiles').select('id, poste').in('role', ['bureau', 'admin'])]);
    const posteDe = new Map(((post as any[]) || []).map((p) => [p.id, p.poste]));
    const noms = ((bur as any[]) || []).sort((a, b) => (posteDe.get(a.id) ? 0 : 1) - (posteDe.get(b.id) ? 0 : 1)).map((m) => `${m.prenom} ${(m.nom || '').slice(0, 1)}.${posteDe.get(m.id) ? ` — ${posteDe.get(m.id)}` : m.role === 'admin' ? ' — Administration' : ''}`);
    const membres = new Set((adh || []).map((a: any) => a.user_id).filter(Boolean)).size || (adh || []).length;
    const bureau = ((bur as any[]) || []).length;
    dessinerHemicycle(document.getElementById('slHemi')!, Math.max(membres, bureau), bureau, noms);
    document.getElementById('slLegende')!.innerHTML = `<strong>${membres}</strong> membres<span class="sl-pt"></span><strong class="r">${bureau}</strong> au bureau`;
  } catch (e) { console.error(e); }
}
