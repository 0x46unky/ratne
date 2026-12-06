-- Ratne – Update für v5: laufendes Spiel geräteübergreifend (je Spieler und Sprache).
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und "Run" klicken.
--
-- Der Server speichert das aktuelle Spiel und wertet es selbst aus:
-- Sobald ein Spiel gewonnen oder verloren ist, trägt er das Ergebnis genau
-- einmal in die Statistik ein (auch wenn mehrere Geräte beteiligt sind).

-- Spiele bekommen eine eindeutige ID, damit kein Spiel doppelt zählt.
alter table public.games add column if not exists game_id uuid;
create unique index if not exists games_game_id_unique on public.games (game_id) where game_id is not null;

create table if not exists public.current_games (
  player_id  uuid not null references public.players (id) on delete cascade,
  lang       text not null check (lang in ('en', 'de')),
  game_id    uuid not null,
  solution   text not null check (solution ~ '^[a-zäöü]{5}$'),
  guesses    text[] not null default '{}',
  status     text not null default 'playing' check (status in ('playing', 'won', 'lost')),
  updated_at timestamptz not null default now(),
  primary key (player_id, lang)
);
alter table public.current_games enable row level security;
revoke all on public.current_games from anon, authenticated;

-- Abgleich des laufenden Spiels. Das Gerät schickt seinen Stand, der Server
-- antwortet mit dem gültigen Stand (den das Gerät dann übernimmt).
--  * gleiches Spiel, Gerät ist weiter   -> Server übernimmt die neuen Versuche
--  * anderes Spiel, Server-Spiel beendet oder noch ohne Versuch -> neues Spiel gilt
--  * sonst                               -> Server-Stand gewinnt
create or replace function public.sync_game(p_player uuid, p_lang text, p_game_id uuid,
                                            p_solution text, p_guesses text[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  r        public.current_games%rowtype;
  n        int := coalesce(array_length(p_guesses, 1), 0);
  stored_n int;
  v_status text;
  changed  boolean := false;
begin
  if not exists (select 1 from public.players where id = p_player) then
    raise exception 'unknown_player' using errcode = 'P0001';
  end if;
  if p_lang not in ('en', 'de') or p_solution !~ '^[a-zäöü]{5}$' or n > 6
     or exists (select 1 from unnest(p_guesses) g where g !~ '^[a-zäöü]{5}$')
     -- nach dem Lösungswort darf kein weiterer Versuch folgen
     or exists (select 1 from unnest(p_guesses) with ordinality u(g, i) where g = p_solution and i < n) then
    raise exception 'invalid_game' using errcode = 'P0001';
  end if;

  v_status := case
    when n > 0 and p_guesses[n] = p_solution then 'won'
    when n >= 6 then 'lost'
    else 'playing' end;

  select * into r from public.current_games c
  where c.player_id = p_player and c.lang = p_lang
  for update;

  if not found then
    insert into public.current_games (player_id, lang, game_id, solution, guesses, status)
    values (p_player, p_lang, p_game_id, p_solution, p_guesses, v_status);
    changed := true;
  else
    stored_n := coalesce(array_length(r.guesses, 1), 0);
    if r.game_id = p_game_id then
      if r.status = 'playing' and r.solution = p_solution and n > stored_n
         and p_guesses[1:stored_n] = r.guesses then
        update public.current_games
        set guesses = p_guesses, status = v_status, updated_at = now()
        where player_id = p_player and lang = p_lang;
        changed := true;
      end if;
    elsif (r.status <> 'playing' or stored_n = 0)
          and not exists (select 1 from public.games where game_id = p_game_id) then
      update public.current_games
      set game_id = p_game_id, solution = p_solution, guesses = p_guesses,
          status = v_status, updated_at = now()
      where player_id = p_player and lang = p_lang;
      changed := true;
    end if;
  end if;

  if changed and v_status <> 'playing' then
    insert into public.games (player_id, lang, won, guesses, game_id)
    values (p_player, p_lang, v_status = 'won', n, p_game_id)
    on conflict do nothing;
  end if;

  return (select jsonb_build_object('game_id', c.game_id, 'solution', c.solution,
                                    'guesses', to_jsonb(c.guesses), 'status', c.status)
          from public.current_games c
          where c.player_id = p_player and c.lang = p_lang);
end;
$$;

grant execute on function public.sync_game(uuid, text, uuid, text, text[]) to anon;

-- Eigenen Spieler löschen (samt aller Spiele). Nur mit der geheimen Spieler-ID möglich.
create or replace function public.delete_player(p_player uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.players where id = p_player;
$$;
grant execute on function public.delete_player(uuid) to anon;
