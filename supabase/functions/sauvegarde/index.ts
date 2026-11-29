import { ZipWriter, Uint8ArrayReader, Uint8ArrayWriter, configure } from 'npm:@zip.js/zip.js@2.7.52';
configure({ useWebWorkers: false, useCompressionStream: false });
import { admin, sendMail, layout, esc, FROM } from '../_shared/lib.ts';

function motDePasse() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint32Array(24));
  return Array.from(r, (x) => abc[x % abc.length]).join('').replace(/(.{6})(?=.)/g, '$1-');
}

// Sauvegarde hebdomadaire : toutes les tables + la liste des comptes (sans mots de passe),
// dans un ZIP chiffré AES-256 (mot de passe propre à chaque sauvegarde, visible des seuls admins dans
// Téléchargements → Archives, effacé au bout d'un an), envoyée à l'adresse du Parlement. Déclenchée par pg_cron avec un secret.
const TABLES = ['profiles', 'adhesions', 'events', 'event_signups', 'presences', 'camp_posts', 'camp_votes', 'camp_roles',
  'candidatures', 'motions', 'motion_votes', 'elections', 'election_candidats', 'election_votants',
  'newsletter_subscribers', 'newsletters', 'contact_messages', 'member_messages', 'bureau_taches', 'bureau_messages', 'bureau_notes', 'reglages'];

Deno.serve(async (req) => {
  const secret = Deno.env.get('BACKUP_SECRET');
  if (!secret || req.headers.get('x-sauvegarde') !== secret) return new Response('Interdit', { status: 403 });
  const db = admin();
  const dump: Record<string, unknown[]> = {};
  const compte: Record<string, number> = {};
  for (const t of TABLES) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from(t).select('*').range(from, from + 999);
      if (error) { console.error(t, error.message); break; }
      rows.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    dump[t] = rows; compte[t] = rows.length;
  }
  // Comptes : identité et dates uniquement (jamais les mots de passe)
  const users: unknown[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) { console.error(error.message); break; }
    users.push(...data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, email_confirmed_at: u.email_confirmed_at, last_sign_in_at: u.last_sign_in_at, banned_until: (u as any).banned_until, user_metadata: u.user_metadata })));
    if (data.users.length < 1000) break;
  }
  dump['auth_users'] = users; compte['auth_users'] = users.length;

  const date = new Date().toISOString().slice(0, 10);
  const brut = new TextEncoder().encode(JSON.stringify({ format: 'parlement-jpv-sauvegarde-v1', date: new Date().toISOString(), tables: dump }));
  const mdp = motDePasse();
  const zw = new ZipWriter(new Uint8ArrayWriter(), { password: mdp, encryptionStrength: 3, zipCrypto: false, level: 6 });
  await zw.add(`sauvegarde-parlement-jpv-${date}.json`, new Uint8ArrayReader(brut));
  const gz: Uint8Array = await zw.close();
  const total = Object.values(compte).reduce((a, n) => a + n, 0);
  const dest = Deno.env.get('BACKUP_EMAIL') || Deno.env.get('SMTP_USER')!;
  const nomZip = `sauvegarde-parlement-jpv-${date}.zip`;
  const heure = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', 'h');
  const jour = new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
  const { data: rang, error: eMdp } = await db.from('archives_pdf').insert({ fichier: nomZip, documents: Object.keys(compte).length, destinataire: dest, test: false, mot_de_passe: mdp, libelle: 'Sauvegarde de la base de données', demande_par: 'la sauvegarde automatique' }).select('id').single();
  if (eMdp) { console.error(eMdp); return new Response(JSON.stringify({ ok: false, error: 'mot de passe non enregistré, rien envoyé' }), { status: 500 }); }
  try {
  await sendMail({
    from: FROM, to: dest, subject: `Sauvegarde du site — ${date}`,
    html: layout({ title: `Sauvegarde du ${jour}`, body: `<p>Sauvegarde automatique de la base du site : <strong>${total}</strong> lignes, ${(gz.length / 1024).toFixed(0)} Ko.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;"><tr><td style="border-left:4px solid #d62839;background:#fdecee;border-radius:6px;padding:14px 16px;font-size:14.5px;line-height:1.55;">
        <strong>Fichier chiffré.</strong> La pièce jointe est un ZIP protégé par mot de passe (AES-256). Le mot de passe, différent à chaque sauvegarde, n'est volontairement <strong>pas</strong> dans cet email : un administrateur le trouve sur <strong>parlementjpv.fr → Espace bureau → Téléchargements → Archives</strong>, à la ligne du ${jour} à ${heure}. Il est effacé au bout d'un an.</td></tr></table>
      <table style="border-collapse:collapse;font-size:14px;">${Object.entries(compte).map(([t, n]) => `<tr><td style="padding:2px 16px 2px 0;">${esc(t)}</td><td style="text-align:right;">${n}</td></tr>`).join('')}</table>
      <p style="color:#555;font-size:13px;">Données personnelles d'élèves : ne pas transférer. Pour restaurer, transmets le fichier et son mot de passe à la personne qui gère le site.</p>` }),
    attachments: [{ filename: nomZip, content: gz, contentType: 'application/zip' }],
  });
  } catch (e) { console.error(e); await db.from('archives_pdf').delete().eq('id', rang.id); return new Response(JSON.stringify({ ok: false, error: 'email non parti' }), { status: 500 }); }
  return new Response(JSON.stringify({ ok: true, lignes: total, ko: Math.round(gz.length / 1024) }), { headers: { 'Content-Type': 'application/json' } });
});
