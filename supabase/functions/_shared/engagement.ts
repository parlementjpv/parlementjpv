import postes from './postes.json' with { type: 'json' };
import { sendMail, layout, button, esc, FROM, SITE } from './lib.ts';

// Engagement des membres du bureau : texte unique, partagé par la page /engagement/, les emails et le PDF.
export const VERSION_ENGAGEMENT = '2026-12';
export const missionDe = (poste: string | null) => (postes as { titre: string; role: string }[]).find((p) => p.titre === poste)?.role || null;

/** Les articles de l'engagement. `fonction` : « Président·e », ou « membre du bureau » / « administrateur ». */
export function articles(fonction: string, mission: string | null, role: string) {
  return [
    { t: 'Acceptation des fonctions', p: [`J'accepte les fonctions de ${fonction} au sein du bureau du Parlement JPV, instance lycéenne du lycée Jean-Pierre Vernant (Sèvres), placée sous la responsabilité du CVL, pour la durée de mon mandat.`, ...(mission ? [`Ma mission : ${mission}`] : [])] },
    { t: 'Confidentialité', p: [
      "L'espace bureau me donne accès à des informations qui ne doivent pas sortir du bureau : données personnelles des élèves (noms, classes, adresses email), candidatures et leurs évaluations, listes de présence, résultats avant leur publication, discussions, notes et décisions internes, boîte mail du Parlement, documents et mots de passe des archives.",
      "Je m'engage à garder ces informations pour moi : je ne les transmets à personne en dehors du bureau, je ne fais ni capture d'écran ni copie, je ne les publie nulle part (réseaux sociaux, messageries, groupes de classe).",
      "Cet engagement continue après la fin de mon mandat.",
    ] },
    { t: 'Utilisation de mon accès', p: [
      "J'utilise l'espace bureau uniquement pour ma mission. Mon compte est personnel : je ne prête jamais mon mot de passe et je ne laisse pas ma session ouverte sur un appareil partagé.",
      ...(role === 'admin' ? ["En tant qu'administrateur, j'ai accès à toutes les données du site : je n'y accède que lorsque c'est nécessaire, et chaque action est enregistrée dans le journal."] : []),
      "Si je constate une fuite, une erreur ou un accès anormal, je préviens immédiatement l'administrateur du site.",
    ] },
    { t: 'Règles à respecter', p: [
      "Je respecte la charte du Parlement JPV et le règlement intérieur du lycée.",
      "Je reste neutre et impartial·e : je traite tous les membres de la même manière, sans favoriser personne dans les débats, les candidatures, les votes ou les inscriptions.",
      "Je participe aux réunions du bureau, je préviens en cas d'absence et je réalise les tâches qui me sont confiées dans les délais.",
      "Je respecte les décisions prises collectivement par le bureau, même si je n'étais pas d'accord, et je parle au nom du Parlement uniquement lorsque le bureau m'y autorise.",
      "J'ai une attitude respectueuse envers tous les membres, dans le lycée comme en ligne.",
    ] },
    { t: 'Manquements et fin des fonctions', p: [
      "En cas de manquement à cet engagement, l'administrateur peut me retirer mes fonctions et mon accès à l'espace bureau, sans préjudice des sanctions prévues par le règlement intérieur du lycée.",
      "À la fin de mon mandat, mon accès à l'espace bureau est retiré ; l'obligation de confidentialité demeure.",
    ] },
  ];
}
export const fonctionDe = (role: string, poste: string | null) => poste || (role === 'admin' ? 'administrateur·rice du site' : 'membre du bureau');

/** Crée (ou remplace) l'engagement à signer et envoie l'email de nomination. */
export async function creerEngagement(db: any, userId: string, role: string, poste: string | null, nommePar: string) {
  await db.from('engagements_bureau').update({ statut: 'annule' }).eq('user_id', userId).eq('statut', 'en_attente');
  const { error } = await db.from('engagements_bureau').insert({ user_id: userId, role, poste, version: VERSION_ENGAGEMENT, nomme_par: nommePar });
  if (error) { console.error('engagement', error.message); return false; }
  await mailEngagement(db, userId, role, poste, nommePar, false);
  return true;
}

export async function mailEngagement(db: any, userId: string, role: string, poste: string | null, nommePar: string, relance: boolean) {
  const { data: u } = await db.auth.admin.getUserById(userId);
  const { data: p } = await db.from('profiles').select('prenom').eq('id', userId).maybeSingle();
  if (!u?.user?.email) return;
  const fonction = fonctionDe(role, poste), mission = missionDe(poste);
  try {
    await sendMail({ from: FROM, to: u.user.email, subject: relance ? `Rappel : ton engagement au bureau du Parlement JPV attend ta signature` : `Tu es nommé·e ${fonction} du Parlement JPV — acceptes-tu tes fonctions ?`,
      html: layout({ title: relance ? `${esc(p?.prenom || '')}, ton engagement n'est pas encore signé` : `${esc(p?.prenom || '')}, le bureau te confie une fonction`, body: `
        <p>${relance ? "Il y a quelques jours, tu as été nommé·e" : `${nommePar ? `<strong>${esc(nommePar)}</strong> t'a nommé·e` : 'Tu as été nommé·e'}`} <strong>${esc(fonction)}</strong> au bureau du Parlement JPV.${relance ? ' Ton accès à l\'espace bureau reste bloqué tant que tu n\'as pas signé ton engagement.' : ''}</p>
        ${mission ? `<p style="border-left:4px solid #0b1d3a;background:#f3f4f7;padding:12px 16px;border-radius:6px;"><strong>Ta mission :</strong> ${esc(mission)}</p>` : ''}
        <p>Avant d'accéder à l'espace bureau, nous te demandons de <strong>confirmer que tu acceptes ces fonctions</strong> et de <strong>signer ton engagement</strong>. Il tient en une page :</p>
        <ul style="padding-left:20px;line-height:1.6;"><li><strong>la confidentialité</strong> : tu auras accès à des informations sur les élèves et sur le fonctionnement du bureau, que tu devras garder pour toi, même après ton mandat ;</li>
        <li><strong>les règles à respecter</strong> : neutralité, respect de la charte, présence aux réunions, tâches faites à temps ;</li><li><strong>l'utilisation de ton accès</strong> au site.</li></ul>
        ${button(`${SITE}/engagement/`, 'Lire et signer mon engagement')}
        <p>Si tu ne souhaites pas ces fonctions, tu peux aussi les refuser depuis cette page.</p>
        <p style="color:#5d6477;font-size:13.5px;">Connecte-toi avec ton compte du site si on te le demande.</p>` }) });
  } catch (e) { console.error(e); }
}

/** PDF d'un engagement signé (une ou plusieurs pages, ajouté à un document existant ou nouveau). */
export async function pdfEngagement(e: any, nom: string, d?: any) {
  const { DocPdf, C, date } = await import('./pdf.ts');
  const fonction = fonctionDe(e.role, e.poste);
  const doc = d || await DocPdf.creer(`Engagement — ${fonction}`, `${nom} · Parlement JPV`, true, 'le site du Parlement JPV');
  if (d) { d.page(); d.titreSection(`Engagement de ${nom} — ${fonction}`); }
  doc.fiche([['Membre', nom], ['Fonction', fonction], ['Nommé·e par', e.nomme_par || '—'], ['Nomination', date(e.created_at, true)], ['Signé le', date(e.signe_at, true)]]);
  articles(fonction, missionDe(e.poste), e.role).forEach((a, i) => {
    doc.place(60); doc.titreSection(`Article ${i + 1} — ${a.t}`);
    for (const p of a.p) { doc.texte(p, '', 9.8); doc.espace(4); }
  });
  doc.place(120); doc.espace(8); doc.titreSection('Signature', C.rouge);
  doc.texte("J'ai lu cet engagement et j'accepte mes fonctions. Je m'engage à garder pour moi toutes les informations auxquelles j'ai accès sur le site, pendant et après mon mandat. Je respecterai les règles de l'article 4 et la charte du Parlement JPV.", '', 9.5);
  doc.espace(10);
  doc.texte(`Signé électroniquement par : ${e.signature_nom}`, '', 12);
  doc.texte(`Le ${date(e.signe_at, true)} (heure de Paris), depuis son compte personnel du site parlementjpv.fr.`, '', 9);
  doc.texte(`Référence : ${e.id} · version ${e.version}`, '', 8);
  return doc;
}
