-- Ratne – Update für v7: Wortlänge 5 oder 6 Buchstaben.
-- Statistik, Bestenliste und laufendes Spiel getrennt nach Sprache UND Wortlänge.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
-- Bisherige Spiele zählen als 5-Buchstaben-Spiele. Es werden keine Spieldaten gelöscht.

-- ---------- Tabellen ----------
alter table public.games add column if not exists len smallint not null default 5;
alter table public.games drop constraint if exists games_len_check;
alter table public.games add constraint games_len_check check (len in (5, 6));

alter table public.current_games add column if not exists len smallint not null default 5;
alter table public.current_games drop constraint if exists current_games_len_check;
alter table public.current_games add constraint current_games_len_check check (len in (5, 6));
alter table public.current_games drop constraint if exists current_games_solution_check;
alter table public.current_games add constraint current_games_solution_check
  check (solution ~ '^[a-zäöü]+$' and char_length(solution) = len);
alter table public.current_games drop constraint if exists current_games_pkey;
alter table public.current_games add primary key (player_id, lang, len);

-- ---------- alte Funktionen ersetzen ----------
drop function if exists public.sync_game(uuid, text, uuid, text, text[]);
drop function if exists public.my_stats(uuid, text);
drop function if exists public.leaderboard(text, int);
drop function if exists public.reset_player(uuid, text);
drop function if exists public.player_summary(text);

-- Eigene Statistik zurücksetzen. null = alle Sprachen bzw. Längen.
create function public.reset_player(p_player uuid, p_lang text default null, p_len int default null)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.games
  where player_id = p_player
    and (p_lang is null or lang = p_lang)
    and (p_len is null or len = p_len);
$$;

-- Statistik aller Spieler für Sprache/Länge (null = alle).
create function public.player_summary(p_lang text default null, p_len int default null)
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
    where (p_lang is null or lang = p_lang) and (p_len is null or len = p_len)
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
revoke all on function public.player_summary(text, int) from public, anon, authenticated;

-- Öffentliche Bestenliste (ohne Spieler-IDs).
create function public.leaderboard(p_lang text default null, p_len int default null, p_limit int default 20)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint)
language sql stable security definer set search_path = ''
as $$
  select name, played, wins, win_pct, max_streak
  from public.player_summary(p_lang, p_len)
  order by wins desc, win_pct desc, max_streak desc, played asc, name
  limit least(greatest(p_limit, 1), 100);
$$;

-- Statistik eines Spielers (Kopfzeile, Anmeldung per Code).
create function public.my_stats(p_player uuid, p_lang text default null, p_len int default null)
returns table (name text, played bigint, wins bigint, win_pct int, max_streak bigint, current_streak bigint)
language sql stable security definer set search_path = ''
as $$
  select p.name, coalesce(s.played, 0), coalesce(s.wins, 0), coalesce(s.win_pct, 0),
         coalesce(s.max_streak, 0), coalesce(s.current_streak, 0)
  from public.players p
  left join public.player_summary(p_lang, p_len) s on s.player_id = p.id
  where p.id = p_player;
$$;

-- Abgleich des laufenden Spiels (je Spieler, Sprache und Wortlänge).
--  * gleiches Spiel, Gerät ist weiter   -> Server übernimmt die neuen Versuche
--  * anderes Spiel, Server-Spiel beendet oder noch ohne Versuch -> neues Spiel gilt
--  * sonst                               -> Server-Stand gewinnt
create function public.sync_game(p_player uuid, p_lang text, p_len int, p_game_id uuid,
                                 p_solution text, p_guesses text[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  r        public.current_games%rowtype;
  n        int := coalesce(array_length(p_guesses, 1), 0);
  stored_n int;
  v_status text;
  v_word   text;
  changed  boolean := false;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  v_word := '^[a-zäöü]{' || p_len || '}$';
  if p_lang not in ('en', 'de') or p_len not in (5, 6) or p_solution !~ v_word or n > 6
     or exists (select 1 from unnest(p_guesses) g where g !~ v_word)
     -- nach dem Lösungswort darf kein weiterer Versuch folgen
     or exists (select 1 from unnest(p_guesses) with ordinality u(g, i) where g = p_solution and i < n) then
    raise exception 'invalid_game' using errcode = 'P0001';
  end if;

  v_status := case
    when n > 0 and p_guesses[n] = p_solution then 'won'
    when n >= 6 then 'lost'
    else 'playing' end;

  select * into r from public.current_games c
  where c.player_id = p_player and c.lang = p_lang and c.len = p_len
  for update;

  if not found then
    insert into public.current_games (player_id, lang, len, game_id, solution, guesses, status)
    values (p_player, p_lang, p_len, p_game_id, p_solution, p_guesses, v_status);
    changed := true;
  else
    stored_n := coalesce(array_length(r.guesses, 1), 0);
    if r.game_id = p_game_id then
      if r.status = 'playing' and r.solution = p_solution and n > stored_n
         and p_guesses[1:stored_n] = r.guesses then
        update public.current_games
        set guesses = p_guesses, status = v_status, updated_at = now()
        where player_id = p_player and lang = p_lang and len = p_len;
        changed := true;
      end if;
    elsif (r.status <> 'playing' or stored_n = 0)
          and not exists (select 1 from public.games where game_id = p_game_id) then
      update public.current_games
      set game_id = p_game_id, solution = p_solution, guesses = p_guesses,
          status = v_status, updated_at = now()
      where player_id = p_player and lang = p_lang and len = p_len;
      changed := true;
    end if;
  end if;

  if changed and v_status <> 'playing' then
    insert into public.games (player_id, lang, len, won, guesses, game_id)
    values (p_player, p_lang, p_len, v_status = 'won', n, p_game_id)
    on conflict do nothing;
  end if;

  return (select jsonb_build_object('game_id', c.game_id, 'solution', c.solution,
                                    'guesses', to_jsonb(c.guesses), 'status', c.status)
          from public.current_games c
          where c.player_id = p_player and c.lang = p_lang and c.len = p_len);
end;
$$;

grant execute on function public.reset_player(uuid, text, int)                   to anon;
grant execute on function public.leaderboard(text, int, int)                     to anon;
grant execute on function public.my_stats(uuid, text, int)                       to anon;
grant execute on function public.sync_game(uuid, text, int, uuid, text, text[])  to anon;
