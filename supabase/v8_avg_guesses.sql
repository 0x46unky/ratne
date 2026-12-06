-- Ratne – Update für v8: durchschnittlich gebrauchte Versuche (nur gewonnene Spiele).
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
-- Es werden keine Daten verändert, nur Funktionen ersetzt.

drop function if exists public.leaderboard(text, int, int);
drop function if exists public.my_stats(uuid, text, int);
drop function if exists public.player_summary(text, int);

-- Statistik aller Spieler für Sprache/Länge (null = alle).
create function public.player_summary(p_lang text default null, p_len int default null)
returns table (player_id uuid, name text, played bigint, wins bigint, win_pct int,
               max_streak bigint, current_streak bigint, win_guesses bigint, avg_guesses numeric)
language sql stable security definer set search_path = ''
as $$
  with g as (
    -- Jede Niederlage beginnt eine neue Gruppe; Siege in einer Gruppe = Serie
    select player_id, won, guesses,
           count(*) filter (where not won)
             over (partition by player_id order by created_at, id) as grp
    from public.games
    where (p_lang is null or lang = p_lang) and (p_len is null or len = p_len)
  ),
  streaks as (
    select player_id, grp, count(*) filter (where won) as s
    from g group by player_id, grp
  ),
  agg as (
    select player_id, count(*) as played, count(*) filter (where won) as wins,
           coalesce(sum(guesses) filter (where won), 0) as win_guesses,
           max(grp) as last_grp
    from g group by player_id
  )
  select p.id, p.name, a.played, a.wins,
         round(100.0 * a.wins / a.played)::int,
         (select max(s.s) from streaks s where s.player_id = a.player_id),
         (select s.s from streaks s where s.player_id = a.player_id and s.grp = a.last_grp),
         a.win_guesses,
         case when a.wins > 0 then round(a.win_guesses::numeric / a.wins, 2) end
  from agg a join public.players p on p.id = a.player_id;
$$;
revoke all on function public.player_summary(text, int) from public, anon, authenticated;

-- Öffentliche Bestenliste (ohne Spieler-IDs).
-- Reihenfolge: Siege, Siegquote, weniger Versuche im Schnitt, längste Serie.
create function public.leaderboard(p_lang text default null, p_len int default null, p_limit int default 20)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint, avg_guesses numeric)
language sql stable security definer set search_path = ''
as $$
  select name, played, wins, win_pct, max_streak, avg_guesses
  from public.player_summary(p_lang, p_len)
  order by wins desc, win_pct desc, avg_guesses asc nulls last, max_streak desc, played asc, name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Statistik eines Spielers (Kopfzeile, Anmeldung per Code).
create function public.my_stats(p_player uuid, p_lang text default null, p_len int default null)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint,
               current_streak bigint, win_guesses bigint, avg_guesses numeric)
language sql stable security definer set search_path = ''
as $$
  select p.name, coalesce(s.played, 0), coalesce(s.wins, 0), coalesce(s.win_pct, 0),
         coalesce(s.max_streak, 0), coalesce(s.current_streak, 0),
         coalesce(s.win_guesses, 0), s.avg_guesses
  from public.players p
  left join public.player_summary(p_lang, p_len) s on s.player_id = p.id
  where p.id = p_player;
$$;

grant execute on function public.leaderboard(text, int, int) to anon;
grant execute on function public.my_stats(uuid, text, int)   to anon;
