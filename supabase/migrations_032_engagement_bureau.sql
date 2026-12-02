-- 032 — Engagement des membres du bureau : à chaque nomination, un engagement à signer (fonctions, confidentialité, règles).
-- Tant qu'il n'est pas signé, l'accès au bureau est bloqué (is_bureau / est_admin et fonctions serveur).
create table if not exists public.engagements_bureau (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  role          text not null check (role in ('bureau', 'admin')),
  poste         text,
  version       text not null default '2026-12',
  statut        text not null default 'en_attente' check (statut in ('en_attente', 'signe', 'refuse', 'annule')),
  signature_nom text,
  signe_at      timestamptz,
  refuse_at     timestamptz,
  motif_refus   text,
  ip            text,
  appareil      text,
  nomme_par     text,
  relance_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists engagements_bureau_user on public.engagements_bureau (user_id, statut);
alter table public.engagements_bureau enable row level security;
drop policy if exists "engagement: le sien" on public.engagements_bureau;
create policy "engagement: le sien" on public.engagements_bureau for select using (user_id = auth.uid());
drop policy if exists "engagement: admins" on public.engagements_bureau;
create policy "engagement: admins" on public.engagements_bureau for select using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));
grant select on public.engagements_bureau to authenticated;

create or replace function public.engagement_en_attente(p_uid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.engagements_bureau where user_id = p_uid and statut = 'en_attente');
$$;
create or replace function public.is_bureau()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('bureau', 'admin')) and not public.engagement_en_attente(auth.uid());
$$;
create or replace function public.est_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and not coalesce(banni, false)) and not public.engagement_en_attente(auth.uid());
$$;
