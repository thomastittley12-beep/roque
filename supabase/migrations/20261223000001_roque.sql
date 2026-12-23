-- Roque : chaque personne ne voit et ne modifie que ses propres lignes.
-- Les heures sont en millisecondes (Date.now()) pour rester identiques à celles de l'appareil.

create table public.accounts (
  pseudo text primary key check (pseudo ~ '^[a-z0-9_-]{3,20}$'),
  user_id uuid unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.accounts is 'Comptes créés par la fonction « compte ». Invisible depuis l''app.';

create table public.profiles (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null default 'me' check (id = 'me'),
  pseudo text check (char_length(pseudo) <= 40),
  chesscom text check (char_length(chesscom) <= 40),
  lichess text check (char_length(lichess) <= 40),
  puzzle jsonb,
  settings jsonb check (pg_column_size(settings) < 8192),
  onboarded boolean,
  created_at bigint,
  updated_at bigint not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.games (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 80),
  source text,
  url text check (char_length(url) <= 300),
  pgn text check (char_length(pgn) <= 60000),
  white text check (char_length(white) <= 80),
  black text check (char_length(black) <= 80),
  white_elo integer,
  black_elo integer,
  result text,
  me text check (me in ('white', 'black')),
  played_at bigint,
  time_class text,
  time_control text check (char_length(time_control) <= 40),
  "end" text check (char_length("end") <= 80),
  site_accuracy jsonb check (pg_column_size(site_accuracy) < 1024),
  summary jsonb check (pg_column_size(summary) < 16384),
  updated_at bigint not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  check (deleted or pgn is not null)
);

create table public.reviews (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 80),
  review jsonb check (pg_column_size(review) < 262144),
  updated_at bigint not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  check (deleted or review is not null)
);
comment on table public.reviews is 'Analyse complète d''une partie ; id = games.id.';

create table public.attempts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 80),
  puzzle_id text check (char_length(puzzle_id) <= 80),
  mode text,
  ok boolean,
  ms integer,
  puzzle_rating integer,
  delta integer,
  rating_after integer,
  themes text[] check (cardinality(themes) <= 40),
  at bigint,
  updated_at bigint not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.cards (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 120),
  kind text,
  fen text check (char_length(fen) <= 120),
  solution text[] check (cardinality(solution) <= 20),
  info jsonb check (pg_column_size(info) < 8192),
  srs jsonb check (pg_column_size(srs) < 1024),
  updated_at bigint not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);
comment on table public.cards is 'Cartes à répétition espacée : tes erreurs et tes ouvertures.';

create table public.runs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 80),
  mode text,
  score integer,
  at bigint,
  detail jsonb check (pg_column_size(detail) < 16384),
  updated_at bigint not null,
  deleted boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- La version la plus récente gagne ; l'heure de réception sert de curseur aux autres appareils.
create function public.keep_latest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;
revoke execute on function public.keep_latest() from public, anon, authenticated;

-- Le nombre de comptes est plafonné : la base gratuite est petite et l'adresse de l'app est publique.
create function public.cap_accounts() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727);
  if (select count(*) from public.accounts) >= 10 then
    raise exception 'plus de place' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.cap_accounts() from public, anon, authenticated;
create trigger cap_accounts before insert on public.accounts for each row execute function public.cap_accounts();

alter table public.accounts enable row level security;
revoke all on public.accounts from anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'games', 'reviews', 'attempts', 'cards', 'runs'] loop
    execute format('create trigger keep_latest before insert or update on public.%I for each row execute function public.keep_latest()', t);
    execute format('create index %I on public.%I (user_id, synced_at)', t || '_sync', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    -- Seuls les comptes créés par la fonction « compte » portent la marque roque.
    execute format($p$create policy "ses propres lignes" on public.%I for all to authenticated
      using ((select auth.uid()) = user_id and (select auth.jwt() -> 'app_metadata' ->> 'roque') = 'oui')
      with check ((select auth.uid()) = user_id and (select auth.jwt() -> 'app_metadata' ->> 'roque') = 'oui')$p$, t);
  end loop;
end $$;
