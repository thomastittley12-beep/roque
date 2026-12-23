-- Amis et parties en direct.
-- L'app ne fait que lire ces tables : toutes les écritures passent par la fonction « jeu », qui connaît les règles.

alter table public.accounts add column nom text, add column vu_a timestamptz not null default now();
update public.accounts set nom = pseudo where nom is null;
alter table public.accounts alter column nom set not null, add constraint accounts_nom_check check (lower(nom) = pseudo);
comment on table public.accounts is 'Comptes créés par la fonction « creer-compte ». Chacun ne voit que le sien et ceux de ses amis.';
comment on column public.accounts.nom is 'Pseudo tel qu''il a été tapé, majuscules comprises.';
comment on column public.accounts.vu_a is 'Dernier signe de vie de l''app, pour montrer qui est en ligne.';

create table public.amities (
  a uuid not null references auth.users (id) on delete cascade,
  b uuid not null references auth.users (id) on delete cascade,
  a_nom text not null,
  b_nom text not null,
  -- Qui a fait le dernier geste : la demande, ou la fin.
  par uuid not null,
  statut text not null check (statut in ('attente', 'amis', 'fin')),
  a_gagne integer not null default 0,
  b_gagne integer not null default 0,
  nulles integer not null default 0,
  cree_a timestamptz not null default now(),
  maj_a timestamptz not null default now(),
  primary key (a, b),
  check (a < b),
  check (par in (a, b))
);
create index amities_b on public.amities (b);

create table public.parties (
  id uuid primary key default gen_random_uuid(),
  blanc uuid not null references auth.users (id) on delete cascade,
  noir uuid not null references auth.users (id) on delete cascade,
  blanc_nom text not null,
  noir_nom text not null,
  par uuid not null,
  hasard boolean not null default false,
  statut text not null default 'defi' check (statut in ('defi', 'en-cours', 'finie', 'annulee')),
  -- Sans cadence : partie sans limite de temps.
  base_ms integer check (base_ms between 30000 and 10800000),
  inc_ms integer not null default 0 check (inc_ms between 0 and 60000),
  coups text not null default '' check (char_length(coups) <= 6000),
  pendules integer[] not null default '{}',
  blanc_ms integer,
  noir_ms integer,
  -- Heure du dernier coup, en millisecondes : la pendule du camp au trait tourne depuis.
  trait_a bigint,
  nulle_par uuid,
  nulle_blanc integer,
  nulle_noir integer,
  resultat text check (resultat in ('1-0', '0-1', '1/2-1/2')),
  raison text,
  revanche uuid,
  -- Numéro de version : deux gestes simultanés ne peuvent pas s'écraser.
  v integer not null default 1,
  cree_a timestamptz not null default now(),
  maj_a timestamptz not null default now(),
  debut_a bigint,
  fini_a bigint,
  check (blanc <> noir),
  check (par in (blanc, noir)),
  check ((statut = 'finie') = (resultat is not null))
);
-- Gardées dans la ligne : sinon le temps réel ne renvoie pas une grande colonne qui n'a pas changé.
alter table public.parties alter column coups set storage main, alter column pendules set storage main;
create index parties_blanc on public.parties (blanc, statut, maj_a desc);
create index parties_noir on public.parties (noir, statut, maj_a desc);

-- Le score entre deux amis se tient tout seul à la fin de chaque partie.
create function public.tenir_score() returns trigger
language plpgsql set search_path = '' as $$
declare
  x uuid := least(new.blanc, new.noir);
  y uuid := greatest(new.blanc, new.noir);
  g uuid := case new.resultat when '1-0' then new.blanc when '0-1' then new.noir end;
begin
  update public.amities set
    a_gagne = a_gagne + case when g = x then 1 else 0 end,
    b_gagne = b_gagne + case when g = y then 1 else 0 end,
    nulles = nulles + case when g is null then 1 else 0 end,
    maj_a = now()
  where a = x and b = y;
  return null;
end;
$$;
revoke execute on function public.tenir_score() from public, anon, authenticated;
create trigger tenir_score after update of statut on public.parties
  for each row when (old.statut = 'en-cours' and new.statut = 'finie') execute function public.tenir_score();

-- L'heure de présence est celle du serveur, pas celle du téléphone.
create function public.vu_maintenant() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.vu_a := now();
  return new;
end;
$$;
revoke execute on function public.vu_maintenant() from public, anon, authenticated;
create trigger vu_maintenant before update of vu_a on public.accounts for each row execute function public.vu_maintenant();

-- Assez de place pour les amis, sans laisser un inconnu remplir la base gratuite.
create or replace function public.cap_accounts() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727);
  if (select count(*) from public.accounts) >= 50 then
    raise exception 'plus de place' using errcode = 'P0001';
  end if;
  if (select count(*) from public.accounts where created_at > now() - interval '1 hour') >= 12 then
    raise exception 'trop de comptes en une heure' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

alter table public.amities enable row level security;
alter table public.parties enable row level security;
revoke all on public.amities, public.parties from anon, authenticated;
grant select on public.amities, public.parties to authenticated;
grant all on public.amities, public.parties to service_role;
grant select (user_id, pseudo, nom, vu_a), update (vu_a) on public.accounts to authenticated;

create policy "les deux amis" on public.amities for select to authenticated
  using ((select auth.uid()) in (a, b) and ((select auth.jwt()) -> 'app_metadata' ->> 'roque') = 'oui');
create policy "les deux joueurs" on public.parties for select to authenticated
  using ((select auth.uid()) in (blanc, noir) and ((select auth.jwt()) -> 'app_metadata' ->> 'roque') = 'oui');
create policy "soi et ses amis" on public.accounts for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'roque') = 'oui' and (
    user_id = (select auth.uid())
    or user_id in (select case when x.a = (select auth.uid()) then x.b else x.a end from public.amities x where x.statut = 'amis' and (select auth.uid()) in (x.a, x.b))
  ));
create policy "signaler sa présence" on public.accounts for update to authenticated
  using (user_id = (select auth.uid()) and ((select auth.jwt()) -> 'app_metadata' ->> 'roque') = 'oui')
  with check (user_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.amities, public.parties;
  end if;
end $$;
