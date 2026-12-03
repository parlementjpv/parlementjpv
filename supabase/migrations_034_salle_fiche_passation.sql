-- 034 — Hémicycle de Mon espace (« ta place »), fiche membre complète (bureau), passation de fin d'année (admin)

create or replace function public.hemicycle_membres() returns json language sql stable security definer set search_path = public as $$
  with m as (
    select p.id, (p.role in ('bureau', 'admin')) as bureau, min(a.created_at) as depuis
    from public.adhesions a join public.profiles p on p.id = a.user_id
    where not coalesce(p.banni, false) group by p.id, p.role
  ), r as (select id, bureau, row_number() over (partition by bureau order by depuis, id) as rang from m)
  select json_build_object('membres', (select count(*) from m), 'bureau', (select count(*) from m where bureau),
    'est_bureau', (select bureau from r where id = auth.uid()), 'rang', (select rang from r where id = auth.uid()))
  where auth.uid() is not null;
$$;
revoke all on function public.hemicycle_membres() from public, anon;
grant execute on function public.hemicycle_membres() to authenticated;

create or replace function public.fiche_membre(p_user uuid) returns json language plpgsql stable security definer set search_path = public as $$
declare p public.profiles; adm boolean := public.est_admin();
begin
  if not public.is_bureau() then raise exception 'reserve_au_bureau'; end if;
  select * into p from public.profiles where id = p_user;
  if not found then return null; end if;
  return json_build_object(
    'id', p.id, 'prenom', p.prenom, 'nom', p.nom, 'classe', p.classe, 'role', p.role, 'poste', p.poste, 'banni', p.banni, 'compte_cree', p.created_at,
    'email', case when adm then (select email from auth.users where id = p_user) end,
    'adhesion', (select json_build_object('date', a.created_at, 'interets', a.interets, 'message', a.message, 'telephone', case when adm then a.telephone end) from public.adhesions a where a.user_id = p_user order by a.created_at limit 1),
    'engagement', (select json_build_object('statut', e.statut, 'signe_at', e.signe_at, 'poste', e.poste) from public.engagements_bureau e where e.user_id = p_user and e.statut in ('signe', 'en_attente') order by e.created_at desc limit 1),
    'presences', coalesce((select json_agg(json_build_object('titre', e.title, 'date', e.starts_at, 'statut', pr.statut, 'camp', pr.camp) order by e.starts_at desc)
                  from public.presences pr join public.events e on e.id::text = pr.event_key where pr.user_id = p_user), '[]'),
    'inscriptions_a_venir', coalesce((select json_agg(json_build_object('titre', e.title, 'date', e.starts_at, 'reponse', s.reponse, 'camp', s.camp) order by e.starts_at)
                  from public.event_signups s join public.events e on e.id::text = s.event_key where s.user_id = p_user and e.starts_at >= now()), '[]'),
    'candidatures', coalesce((select json_agg(json_build_object('poste', c.poste, 'statut', c.statut, 'date', c.created_at) order by c.created_at desc) from public.candidatures c where c.user_id = p_user), '[]'),
    'taches', coalesce((select json_agg(json_build_object('titre', t.titre, 'statut', t.statut, 'echeance', t.echeance) order by t.created_at desc) from public.bureau_taches t where t.assigne_a = p_user), '[]'),
    'motions', coalesce((select json_agg(json_build_object('texte', m.texte, 'statut', m.statut, 'date', m.created_at) order by m.created_at desc) from public.motions m where m.auteur = p_user), '[]'),
    'elections_votees', (select count(*) from public.election_votants where user_id = p_user),
    'elections_total', (select count(*) from public.elections where statut <> 'brouillon'),
    'sondages_repondus', (select count(*) from public.sondage_reponses where user_id = p_user),
    'sondages_total', (select count(*) from public.sondages),
    'sorties', (select count(*) from public.sortie_inscrits where user_id = p_user)
  );
end $$;
revoke all on function public.fiche_membre(uuid) from public, anon;
grant execute on function public.fiche_membre(uuid) to authenticated;

-- Passation : retire les rôles du bureau (sauf le fondateur et les personnes gardées), prépare l'élection, ouvre les candidatures de l'année suivante
create or replace function public.passation_fin_annee(p_garder uuid[], p_annee text) returns json language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_el uuid; v_nom text;
begin
  if not public.est_admin() then raise exception 'reserve_aux_admins'; end if;
  if p_annee !~ '^\d{4}-\d{4}$' then raise exception 'annee_invalide'; end if;
  select array_agg(id) into v_ids from public.profiles
    where role in ('bureau', 'admin') and id <> 'd2353e1e-dc9d-4d1f-a182-837a9ac48537'::uuid and id <> auth.uid() and not (id = any(coalesce(p_garder, '{}')));
  update public.engagements_bureau set statut = 'annule' where statut = 'en_attente' and user_id = any(coalesce(v_ids, '{}'));
  update public.profiles set role = 'membre', poste = null where id = any(coalesce(v_ids, '{}'));
  insert into public.elections (titre, description, ouverture, fermeture, statut, publiee, created_by)
    values ('Élection du bureau ' || p_annee, 'Élection des membres du bureau du Parlement JPV pour l''année ' || p_annee || '. Dates à confirmer avant l''ouverture.', now() + interval '21 days', now() + interval '28 days', 'brouillon', false, auth.uid())
    returning id into v_el;
  insert into public.reglages (cle, valeur) values ('candidatures_annee', p_annee) on conflict (cle) do update set valeur = excluded.valeur;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into v_nom from public.profiles where id = auth.uid();
  insert into public.journal (acteur, acteur_nom, categorie, resume)
    values (auth.uid(), coalesce(v_nom, ''), 'Passation', 'a lancé la passation de fin d''année : ' || coalesce(array_length(v_ids, 1), 0) || ' rôle(s) du bureau retiré(s), candidatures ouvertes pour ' || p_annee || ', élection préparée (brouillon)');
  return json_build_object('retires', coalesce(array_length(v_ids, 1), 0), 'election', v_el);
end $$;
revoke all on function public.passation_fin_annee(uuid[], text) from public, anon;
grant execute on function public.passation_fin_annee(uuid[], text) to authenticated;

create or replace function public.candidatures_annee() returns text language sql stable security definer set search_path = public as $$
  select valeur from public.reglages where cle = 'candidatures_annee';
$$;
grant execute on function public.candidatures_annee() to anon, authenticated;
