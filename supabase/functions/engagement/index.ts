import { FONDATEUR, admin, json, userFromRequest, cors, readJson, sendMail, layout, esc, FROM, SITE, button, journal } from '../_shared/lib.ts';
import { articles, fonctionDe, missionDe, pdfEngagement } from '../_shared/engagement.ts';
import { slug } from '../_shared/pdf.ts';

// Engagement des membres du bureau : signer (ou refuser) ses fonctions.
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

async function mailAdmins(db: any, sujet: string, html: string, test = false, attachments?: any[]) {
  // Comptes de test (gustave.jeannin14+…) : notification à Gustave uniquement
  if (test) { try { await sendMail({ from: FROM, to: 'gustave.jeannin14@gmail.com', subject: `[TEST] ${sujet}`, html, attachments }); } catch (e) { console.error(e); } return; }
  const { data: ad } = await db.from('profiles').select('id').eq('role', 'admin');
  for (const a of ad || []) {
    const { data: u } = await db.auth.admin.getUserById(a.id);
    if (u?.user?.email) { try { await sendMail({ from: FROM, to: u.user.email, subject: sujet, html, attachments }); } catch (e) { console.error(e); } }
  }
}

/** Mot de bienvenue personnel du fondateur, envoyé à chaque nouveau membre du bureau qui signe. */
async function motDuFondateur(to: string, prenom: string, fonction: string) {
  const GUSTAVE = 'gustave.jeannin@gmail.com';
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2a44;max-width:600px;">
<p>Bonjour ${esc(prenom)},</p>
<p>Je me présente : je m'appelle Gustave Jeannin, et c'est moi qui ai créé le Parlement JPV en 2024, quand j'étais élève au lycée Jean-Pierre Vernant. Je voulais un lieu où l'on apprend à débattre, à argumenter et à décider ensemble, et je suis heureux de voir que l'instance continue de grandir.</p>
<p>Tu viens d'accepter les fonctions de <strong>${esc(fonction)}</strong>, et je tenais à t'écrire personnellement pour te souhaiter la bienvenue au bureau.</p>
<p>Le Parlement, c'est maintenant à vous de le faire vivre : de choisir les sujets, d'organiser les séances, d'embarquer de nouveaux élèves et d'y apporter vos idées. Vous avez toute ma confiance pour lui donner votre propre élan.</p>
<p>Je continue de m'occuper du site et je reste disponible. Si tu as une question, une idée, un souci avec le site ou simplement besoin d'un conseil, n'hésite surtout pas à m'écrire : il suffit de répondre à cet email, ou de m'écrire à <a href="mailto:${GUSTAVE}" style="color:#0f1f4b;">${GUSTAVE}</a>.</p>
<p>Je te souhaite un très beau mandat !</p>
<p style="margin-top:22px;">Gustave Jeannin<br><span style="color:#d62839;font-weight:700;font-size:13.5px;">Fondateur du Parlement JPV</span><br><span style="color:#5d6477;font-size:13px;">${GUSTAVE} · parlementjpv.fr</span></p>
</div>`;
  try { await sendMail({ from: `Gustave Jeannin <${Deno.env.get('SMTP_USER') || 'contact@parlementjpv.fr'}>`, to, replyTo: GUSTAVE, subject: `Bienvenue au bureau, ${prenom} !`, html, brut: true } as any); } catch (e) { console.error('mot fondateur', e); }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  // Rattrapage (clé serveur) : renvoyer le mot du fondateur à quelqu'un qui a déjà signé
  const secret = Deno.env.get('BACKUP_SECRET');
  if (secret && req.headers.get('x-sauvegarde') === secret) {
    const b0 = (await readJson(req)) || {}; const db0 = admin();
    if (b0.action !== 'mot-fondateur' || !b0.userId) return json(req, 400, { error: 'Action inconnue.' });
    const { data: e0 } = await db0.from('engagements_bureau').select('role, poste').eq('user_id', b0.userId).eq('statut', 'signe').order('signe_at', { ascending: false }).limit(1).maybeSingle();
    const { data: u0 } = await db0.auth.admin.getUserById(b0.userId); const { data: p0 } = await db0.from('profiles').select('prenom').eq('id', b0.userId).maybeSingle();
    if (!e0 || !u0?.user?.email) return json(req, 404, { error: 'Aucun engagement signé.' });
    await motDuFondateur(u0.user.email, p0?.prenom || '', fonctionDe(e0.role, e0.poste));
    return json(req, 200, { ok: true, a: u0.user.email });
  }
  const me = await userFromRequest(req);
  if (!me) return json(req, 401, { error: 'Connecte-toi pour signer ton engagement.' });
  const b = (await readJson(req)) || {};
  const db = admin();
  const { data: e } = await db.from('engagements_bureau').select('*').eq('user_id', me.user.id).eq('statut', 'en_attente').order('created_at', { ascending: false }).limit(1).maybeSingle();
  const nom = `${me.profile?.prenom || ''} ${me.profile?.nom || ''}`.trim();
  const test = /^gustave\.jeannin14\+/i.test(me.user.email || '');

  if (b.action === 'voir' || !b.action) {
    if (!e) {
      const { data: der } = await db.from('engagements_bureau').select('statut, signe_at, poste, role, signature_nom, version').eq('user_id', me.user.id).eq('statut', 'signe').order('signe_at', { ascending: false }).limit(1).maybeSingle();
      return json(req, 200, { ok: true, enAttente: false, signe: der || null, articles: der ? articles(fonctionDe(der.role, der.poste), missionDe(der.poste), der.role) : null });
    }
    return json(req, 200, { ok: true, enAttente: true, id: e.id, nom, fonction: fonctionDe(e.role, e.poste), poste: e.poste, role: e.role, nommePar: e.nomme_par, date: e.created_at, articles: articles(fonctionDe(e.role, e.poste), missionDe(e.poste), e.role) });
  }
  if (!e || e.id !== b.id) return json(req, 400, { error: "Aucun engagement en attente : recharge la page." });

  if (b.action === 'signer') {
    if (!b.lu || !b.confidentialite || !b.regles) return json(req, 400, { error: 'Coche les trois engagements avant de signer.' });
    const sig = String(b.signature || '').trim().slice(0, 120);
    if (norm(sig) !== norm(nom)) return json(req, 400, { error: `Pour signer, écris exactement ton prénom et ton nom : ${nom}` });
    const quand = new Date().toISOString();
    const { error } = await db.from('engagements_bureau').update({ statut: 'signe', signature_nom: sig, signe_at: quand, ip: (req.headers.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 60) || null, appareil: (req.headers.get('user-agent') || '').slice(0, 200) }).eq('id', e.id).eq('statut', 'en_attente');
    if (error) return json(req, 500, { error: error.message });
    const fonction = fonctionDe(e.role, e.poste); const art = articles(fonction, missionDe(e.poste), e.role);
    const date = new Date(quand).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' });
    let pj: any[] = [];
    try {
      const { data: fait } = await db.from('engagements_bureau').select('*').eq('id', e.id).single();
      const doc = await pdfEngagement(fait, nom);
      pj = [{ filename: `engagement-${slug(nom)}-${slug(fonction)}.pdf`, content: await doc.finir(), contentType: 'application/pdf' }];
    } catch (x) { console.error('pdf', x); }
    const texte = art.map((a, i) => `<p style="margin:14px 0 4px;"><strong>Article ${i + 1} — ${esc(a.t)}</strong></p>${a.p.map((x) => `<p style="margin:0 0 6px;font-size:14px;">${esc(x)}</p>`).join('')}`).join('');
    try {
      await sendMail({ from: FROM, to: me.user.email!, subject: `Ton engagement de ${fonction} est signé — bienvenue au bureau`, html: layout({ title: `Bienvenue au bureau, ${esc(me.profile?.prenom || '')} !`, body:
        `<p>Tu as accepté tes fonctions de <strong>${esc(fonction)}</strong> et signé ton engagement le ${esc(date)}. Ton accès à l'espace bureau est ouvert.</p>${button(`${SITE}/bureau/`, "Ouvrir l'espace bureau")}
         <p style="margin-top:22px;font-size:13px;color:#5d6477;">Garde cet email : ton engagement signé est joint en PDF, et recopié ci-dessous.</p>
         <div style="border:1px solid #d9dce4;border-radius:8px;padding:6px 18px 14px;">${texte}<p style="margin:16px 0 0;font-size:14px;">Signé électroniquement par <strong>${esc(sig)}</strong>, le ${esc(date)}.</p></div>` }), attachments: pj });
    } catch (x) { console.error(x); }
    if (me.user.id !== FONDATEUR) await motDuFondateur(me.user.email!, me.profile?.prenom || '', fonction);
    await journal(me.user.id, 'Membres', `a signé son engagement de ${fonction}`);
    await mailAdmins(db, `${nom} a signé son engagement (${fonction})`, layout({ title: 'Engagement signé', body: `<p><strong>${esc(nom)}</strong> a accepté ses fonctions de <strong>${esc(fonction)}</strong> et signé son engagement le ${esc(date)}. Son accès à l'espace bureau est ouvert. L'engagement signé est joint en PDF.</p>` }), test, pj);
    return json(req, 200, { ok: true });
  }

  if (b.action === 'refuser') {
    const motif = String(b.motif || '').trim().slice(0, 1000) || null;
    await db.from('engagements_bureau').update({ statut: 'refuse', refuse_at: new Date().toISOString(), motif_refus: motif }).eq('id', e.id);
    // Refus d'une promotion (bureau → admin) : on garde les fonctions déjà signées ; sinon retour au statut de simple membre
    const { data: deja } = await db.from('engagements_bureau').select('role').eq('user_id', me.user.id).eq('statut', 'signe').neq('id', e.id).order('signe_at', { ascending: false }).limit(1).maybeSingle();
    if (deja && e.role === 'admin') await db.from('profiles').update({ role: deja.role === 'admin' ? 'admin' : 'bureau' }).eq('id', me.user.id);
    else await db.from('profiles').update({ role: 'membre', poste: null }).eq('id', me.user.id);
    const fonction = fonctionDe(e.role, e.poste);
    await journal(me.user.id, 'Membres', `a refusé les fonctions de ${fonction}`);
    await mailAdmins(db, `${nom} refuse les fonctions de ${fonction}`, layout({ title: 'Fonctions refusées', body: `<p><strong>${esc(nom)}</strong> a refusé les fonctions de <strong>${esc(fonction)}</strong>. ${e.role === 'admin' ? 'Ses fonctions précédentes au bureau sont conservées si elle en avait.' : `Son rôle est repassé à « membre »${e.poste ? ' et le poste est de nouveau libre' : ''}.`}</p>${motif ? `<p style="border-left:4px solid #d62839;padding-left:12px;white-space:pre-wrap;">${esc(motif)}</p>` : ''}${button(`${SITE}/bureau/#membres`, 'Voir les membres')}` }), test);
    return json(req, 200, { ok: true });
  }
  return json(req, 400, { error: 'Action inconnue.' });
});
