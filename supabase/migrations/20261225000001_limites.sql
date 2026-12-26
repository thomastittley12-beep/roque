-- Limites de taille et de rythme. L'inscription est publique et la base gratuite s'arrête à 500 Mo :
-- sans elles, un seul compte pouvait la remplir et tout bloquer pour les autres.

-- Colonnes restées sans taille maximale.
alter table public.profiles add constraint profiles_puzzle_check check (pg_column_size(puzzle) < 1024);
alter table public.games
  add constraint games_source_check check (char_length(source) <= 20),
  add constraint games_result_check check (char_length(result) <= 10),
  add constraint games_time_class_check check (char_length(time_class) <= 20);
alter table public.attempts
  add constraint attempts_mode_check check (char_length(mode) <= 20),
  add constraint attempts_themes_size check (pg_column_size(themes) < 2048);
alter table public.cards
  add constraint cards_kind_check check (char_length(kind) <= 20),
  add constraint cards_solution_size check (pg_column_size(solution) < 2048);
alter table public.runs add constraint runs_mode_check check (char_length(mode) <= 20);

-- Une ligne d'ouverture de plus de dix coups était refusée, et une carte refusée bloque l'envoi de toutes les autres.
alter table public.cards
  drop constraint cards_id_check, add constraint cards_id_check check (char_length(id) <= 500),
  drop constraint cards_solution_check, add constraint cards_solution_check check (cardinality(solution) <= 80);

-- 40 Mo par compte. Quand la base dépasse 350 Mo, 2 Mo : à 50 comptes, elle ne peut plus atteindre sa limite.
-- Le compte est mesuré avant et après chaque envoi : au-dessus de la limite, il peut encore changer et rétrécir, mais plus grossir.
create function public.limiter_place() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  moi constant uuid := auth.uid();
  mo constant bigint := 1048576;
  octets bigint;
begin
  -- Un envoi à la fois par compte : deux envois simultanés ne peuvent pas passer ensemble sous la limite.
  perform pg_advisory_xact_lock(728, hashtext(moi::text));
  -- Les grandes colonnes sont mesurées à part, sans être relues ; 200 octets couvrent le reste de la ligne et ses index.
  select coalesce(sum(t.n), 0) into octets from (
    select sum(200 + pg_column_size(row(id, url, white, black, time_control, "end", site_accuracy)) + coalesce(pg_column_size(pgn), 0) + coalesce(pg_column_size(summary), 0)) as n
      from public.games where user_id = moi
    union all select sum(200 + pg_column_size(id) + coalesce(pg_column_size(review), 0)) from public.reviews where user_id = moi
    union all select sum(200 + pg_column_size(row(id, puzzle_id, themes))) from public.attempts where user_id = moi
    union all select sum(200 + pg_column_size(row(id, fen, solution, info, srs))) from public.cards where user_id = moi
    union all select sum(200 + pg_column_size(row(id, detail))) from public.runs where user_id = moi
  ) t;
  if tg_when = 'BEFORE' then
    perform set_config('roque.octets', octets::text, true);
  elsif octets > (case when pg_database_size(current_database()) < 350 * mo then 40 * mo else 2 * mo end)
    and octets > current_setting('roque.octets')::bigint then
    raise exception 'ton compte est plein. Tes nouvelles données restent sur cet appareil.' using errcode = 'P0003';
  end if;
  return null;
end;
$$;
revoke execute on function public.limiter_place() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['games', 'reviews', 'attempts', 'cards', 'runs'] loop
    execute format('create trigger limiter_place_avant before insert or update on public.%I for each statement execute function public.limiter_place()', t);
    execute format('create trigger limiter_place_apres after insert or update on public.%I for each statement execute function public.limiter_place()', t);
  end loop;
end $$;

-- Un défi annulé reste dans la table : au plus soixante défis par heure et par personne, cinq quand la base est presque pleine.
create index parties_par on public.parties (par, cree_a);
create function public.limiter_defis() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(729, hashtext(new.par::text));
  if (select count(*) from public.parties where par = new.par and cree_a > now() - interval '1 hour')
    >= (case when pg_database_size(current_database()) < 350 * 1048576::bigint then 60 else 5 end) then
    raise exception 'trop de défis en une heure' using errcode = 'P0002';
  end if;
  return new;
end;
$$;
revoke execute on function public.limiter_defis() from public, anon, authenticated;
create trigger limiter_defis before insert on public.parties for each row execute function public.limiter_defis();

-- Une inscription interrompue gardait sa place et son pseudo pour toujours : elle les rend après dix minutes.
create or replace function public.cap_accounts() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727);
  delete from public.accounts where user_id is null and created_at < now() - interval '10 minutes';
  if (select count(*) from public.accounts) >= 50 then
    raise exception 'plus de place' using errcode = 'P0001';
  end if;
  if (select count(*) from public.accounts where created_at > now() - interval '1 hour') >= 12 then
    raise exception 'trop de comptes en une heure' using errcode = 'P0002';
  end if;
  return new;
end;
$$;

-- L'inscription directe de Supabase est publique : elle permettait de réserver l'adresse d'un pseudo sans créer de compte Roque,
-- et de le rendre impossible à prendre. Un vrai compte porte la marque et n'est jamais touché.
create function public.liberer_pseudo(nom text) returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where email = nom || '@roque.invalid' and raw_app_meta_data ->> 'roque' is distinct from 'oui';
$$;
revoke execute on function public.liberer_pseudo(text) from public, anon, authenticated;
grant execute on function public.liberer_pseudo(text) to service_role;

-- À la suppression d'un compte, le temps réel annonce à tous les inscrits la clé des lignes effacées, sans vérifier leurs droits.
-- Celle d'une amitié dit qui était ami avec qui : un numéro tiré au hasard la remplace dans ces annonces.
alter table public.amities add column cle uuid not null default gen_random_uuid();
create unique index amities_cle on public.amities (cle);
alter table public.amities replica identity using index amities_cle;
