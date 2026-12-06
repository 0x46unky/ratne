-- Ratne – Update für v3: Statistik und Bestenliste getrennt nach Sprache.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
-- Bestehende Spiele bleiben erhalten (die Sprache war schon gespeichert).

drop function if exists public.leaderboard(int);
drop function if exists public.my_stats(uuid);
drop function if exists public.reset_player(uuid);
drop function if exists public.player_summary();

-- Eigene Statistik zurücksetzen. p_lang = null: alle Sprachen.
create function public.reset_player(p_player uuid, p_lang text default null)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.games
  where player_id = p_player and (p_lang is null or lang = p_lang);
$$;

-- Statistik aller Spieler für eine Sprache (p_lang = null: alle Sprachen).
create function public.player_summary(p_lang text default null)
returns table (player_id uuid, name text, played bigint, wins bigint,
               win_pct int, max_streak bigint, current_streak bigint)
language sql stable security definer set search_path = ''
as $$
  with g as (
    -- Jede Niederlage beginnt eine neue Gruppe; Siege in einer Gruppe = Serie
    select player_id, won,
           count(*) filter (where not won)
             over (partition by player_id order by created_at, id) as grp
    from public.games
    where p_lang is null or lang = p_lang
  ),
  streaks as (
    select player_id, grp, count(*) filter (where won) as s
    from g group by player_id, grp
  ),
  agg as (
    select player_id, count(*) as played, count(*) filter (where won) as wins,
           max(grp) as last_grp
    from g group by player_id
  )
  select p.id, p.name, a.played, a.wins,
         round(100.0 * a.wins / a.played)::int,
         (select max(s.s) from streaks s where s.player_id = a.player_id),
         (select s.s from streaks s where s.player_id = a.player_id and s.grp = a.last_grp)
  from agg a join public.players p on p.id = a.player_id;
$$;
revoke all on function public.player_summary(text) from public, anon, authenticated;

-- Öffentliche Bestenliste einer Sprache (ohne Spieler-IDs).
create function public.leaderboard(p_lang text default null, p_limit int default 20)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint)
language sql stable security definer set search_path = ''
as $$
  select name, played, wins, win_pct, max_streak
  from public.player_summary(p_lang)
  order by wins desc, win_pct desc, max_streak desc, played asc, name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Statistik eines Spielers für eine Sprache (Kopfzeile, Anmeldung per Code).
create function public.my_stats(p_player uuid, p_lang text default null)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint, current_streak bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name, coalesce(s.played, 0), coalesce(s.wins, 0), coalesce(s.win_pct, 0),
         coalesce(s.max_streak, 0), coalesce(s.current_streak, 0)
  from public.players p
  left join public.player_summary(p_lang) s on s.player_id = p.id
  where p.id = p_player;
$$;

grant execute on function public.reset_player(uuid, text) to anon;
grant execute on function public.leaderboard(text, int)   to anon;
grant execute on function public.my_stats(uuid, text)     to anon;
