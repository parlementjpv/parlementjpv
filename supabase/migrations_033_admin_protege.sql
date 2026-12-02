-- 033 — Le compte de Gustave Jeannin (administrateur fondateur du site) ne peut jamais perdre son rôle d'admin ni être suspendu.
create or replace function public.proteger_admin_fondateur() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.id = 'd2353e1e-dc9d-4d1f-a182-837a9ac48537'::uuid and (new.role is distinct from 'admin' or coalesce(new.banni, false)) then
    raise exception 'Ce compte est l''administrateur fondateur du site : il ne peut pas perdre son rôle d''administrateur ni être suspendu.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists proteger_admin_fondateur on public.profiles;
create trigger proteger_admin_fondateur before update of role, banni on public.profiles for each row execute function public.proteger_admin_fondateur();
-- Pas d'engagement en attente qui bloquerait son accès
update public.engagements_bureau set statut = 'annule' where user_id = 'd2353e1e-dc9d-4d1f-a182-837a9ac48537' and statut = 'en_attente';
create or replace function public.engagement_en_attente(p_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p_uid <> 'd2353e1e-dc9d-4d1f-a182-837a9ac48537'::uuid and exists (select 1 from public.engagements_bureau where user_id = p_uid and statut = 'en_attente');
$$;
