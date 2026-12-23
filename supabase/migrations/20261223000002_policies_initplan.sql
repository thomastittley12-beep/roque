-- auth.jwt() n'est évalué qu'une fois par requête, pas une fois par ligne.
do $$
declare t text;
begin
  foreach t in array array['profiles', 'games', 'reviews', 'attempts', 'cards', 'runs'] loop
    execute format($p$alter policy "ses propres lignes" on public.%I
      using ((select auth.uid()) = user_id and ((select auth.jwt()) -> 'app_metadata' ->> 'roque') = 'oui')
      with check ((select auth.uid()) = user_id and ((select auth.jwt()) -> 'app_metadata' ->> 'roque') = 'oui')$p$, t);
  end loop;
end $$;
