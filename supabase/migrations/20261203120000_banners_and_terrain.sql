-- Rule 12 — terrain, Banner powers, Banners opened step by step (SPEC.md, rule 12).
--
-- Everything is switched on PER SEASON (planned in /admin): a season with powers = false,
-- terrain = false and open_factions = null plays exactly as before. The running season is
-- untouched (its flags default to off).
--
-- * seasons.terrain: mines score ×2, fortresses count their holder ×1.5, marshes keep soldiers
--   twice as long, the Banner holding every ruin scores its watchtowers ×2.
-- * seasons.powers: Goblins' mines ×3; the Wretches ×1.25 where the season's leader stands; the
--   Knaves' raid (a cell taken in the hour scores the whole hour for them); the Unburied's fresh
--   tokens dilute their seniority half as much; the Changelings' numbers are veiled on the
--   public map (server side, src/lib/map/remote.ts).
-- * seasons.open_factions: the Banners that play this season (null = all five); a sealed Banner
--   cannot be joined nor act, and leaving it is free.
--
-- Mirrored in TypeScript: cellStrength, cellPointsFor, seasonLeader, ageAfterBalance,
-- openBanners (src/lib/game/rules.ts) and scoreHour (src/lib/game/score.ts), tested by
-- tests/powers.test.ts. Numbers: config/game.ts (rule 12).

-- ---------------------------------------------------------------------------
-- 1. Season flags, cell terrain
-- ---------------------------------------------------------------------------
alter table public.seasons
  add column powers boolean not null default false,
  add column terrain boolean not null default false,
  add column open_factions text[];

alter table public.cells
  add column terrain text check (terrain in ('mine', 'fortress', 'marsh', 'ruins'));

-- the layout of src/lib/map/mask.ts (TERRAIN_CELLS), on every season's map (it is only drawn
-- unless the season has terrain); tests/terrain.test.ts checks both lists match
update public.cells c set terrain = t.kind
from (values
  ('mine', 20, 4),
  ('mine', 8, 10),
  ('mine', 42, 4),
  ('mine', 43, 22),
  ('mine', 6, 23),
  ('fortress', 16, 12),
  ('fortress', 32, 12),
  ('fortress', 19, 18),
  ('fortress', 29, 18),
  ('fortress', 10, 14),
  ('fortress', 40, 16),
  ('marsh', 7, 20),
  ('marsh', 13, 22),
  ('marsh', 19, 23),
  ('marsh', 44, 19),
  ('marsh', 30, 26),
  ('ruins', 20, 15),
  ('ruins', 28, 15),
  ('ruins', 22, 16)
) as t (kind, x, y)
where c.x = t.x and c.y = t.y;

-- a new season keeps the terrain
create or replace function public.copy_season_cells(p_from bigint, p_to bigint)
returns void
language sql
set search_path = ''
as $$
  insert into public.cells (season_id, x, y, kind, base_faction_id, owner_faction_id, terrain)
  select p_to, c.x, c.y, c.kind, c.base_faction_id, c.base_faction_id, c.terrain
  from public.cells c where c.season_id = p_from;
$$;

-- ---------------------------------------------------------------------------
-- 2. The rules, one function each (mirrored in src/lib/game/rules.ts)
-- ---------------------------------------------------------------------------

-- the one Banner with the most points before p_before (none while two share the top, or nobody scored)
create function public.season_leader(p_season_id bigint, p_before timestamptz default 'infinity')
returns text
language sql
stable
set search_path = ''
as $$
  with pts as (
    select t.faction_id, sum(t.points) as p from public.score_ticks t
    where t.season_id = p_season_id and t.hour < p_before
    group by t.faction_id
  )
  select case when count(*) = 1 then min(pts.faction_id) end
  from pts
  where pts.p > 0 and pts.p = (select max(x.p) from pts x);
$$;

-- a Banner's strength on a cell: the diminishing rule, then ×1.5 for the holder of a fortress
-- (terrain), then ×1.25 for the Wretches where the leader (not them) holds or stands (powers)
create function public.banner_strength(
  p_total bigint,
  p_faction text,
  p_owner text,
  p_terrain text,
  p_leader text,
  p_leader_here boolean,
  p_powers boolean,
  p_terrain_on boolean,
  p_threshold bigint default 10000
)
returns bigint
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  e bigint := public.effective_force(p_total, p_threshold);
begin
  if p_terrain_on and p_terrain = 'fortress' and p_faction = p_owner then
    e := floor(e * 1.5)::bigint;
  end if;
  if p_powers and p_faction = 'wretches' and p_leader is not null and p_leader <> 'wretches' and p_leader_here then
    e := floor(e * 1.25)::bigint;
  end if;
  return e;
end;
$$;

-- what a cell's points are worth to the Banner holding it: a mine ×2 (×3 for the Goblins with
-- powers); a watchtower ×2 for the Banner holding every ruin
create function public.cell_points_for(
  p_points numeric,
  p_faction text,
  p_terrain text,
  p_watchtower boolean,
  p_ruins_holder text,
  p_powers boolean,
  p_terrain_on boolean
)
returns numeric
language sql
immutable
parallel safe
set search_path = ''
as $$
  select p_points
    * case when p_terrain_on and p_terrain = 'mine' then (case when p_powers and p_faction = 'goblins' then 3 else 2 end) else 1 end
    * case when p_terrain_on and p_watchtower and p_ruins_holder = p_faction then 2 else 1 end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Each Banner's strength per cell, as recompute_cell() and the map read it
-- ---------------------------------------------------------------------------
create or replace view public.cell_strength
with (security_invoker = true) as
select r.cell_id, r.season_id, r.faction_id,
  public.banner_strength(
    r.total, r.faction_id, c.owner_faction_id, c.terrain, s.leader,
    s.leader is not null and (c.owner_faction_id = s.leader or exists (
      select 1 from public.deployments d2 join public.players p2 on p2.wallet = d2.wallet
      where d2.cell_id = r.cell_id and p2.faction_id = s.leader)),
    s.powers, s.terrain) as force
from (
  select d.cell_id, d.season_id, p.faction_id, sum(d.force)::bigint as total
  from public.deployments d
  join public.players p on p.wallet = d.wallet
  where p.faction_id is not null
  group by d.cell_id, d.season_id, p.faction_id
) r
join public.cells c on c.id = r.cell_id
join (select x.id, x.powers, x.terrain, case when x.powers then public.season_leader(x.id) end as leader
      from public.seasons x) s on s.id = r.season_id;

-- ---------------------------------------------------------------------------
-- 4. The game functions, same signatures, with rule 12
-- ---------------------------------------------------------------------------
create or replace function public.apply_balance(
  p_wallet text,
  p_balance numeric,
  p_units_per_soldier numeric,
  p_veteran_days numeric default 30,
  p_dim_threshold bigint default 10000,       -- unused since rules v2 (kept for the signature)
  p_dim_coef double precision default 100     -- unused since rules v2 (kept for the signature)
)
returns table (soldiers bigint, force bigint, reserve bigint, deployed bigint, age_days numeric, trimmed boolean)
language plpgsql
set search_path = ''
as $$
declare
  v public.players;
  v_now timestamptz := now();
  v_age numeric;
  v_soldiers bigint;
  v_force bigint;
  v_deployed bigint;
  v_ratio numeric;
  v_cells bigint[];
  v_cell bigint;
  v_trimmed boolean := false;
  v_unburied boolean;
begin
  if p_balance < 0 or p_units_per_soldier <= 0 then
    raise exception 'invalid_balance';
  end if;

  select * into v from public.players p where p.wallet = p_wallet for update;
  if not found then
    return;
  end if;

  v_age := v.age_days + extract(epoch from (v_now - v.age_updated_at)) / 86400.0;
  -- rule 12: the Unburied's power (the running season has powers): fresh tokens dilute their
  -- seniority only half as much (UNBURIED_DILUTION; ageAfterBalance() in TypeScript)
  v_unburied := v.faction_id = 'unburied' and exists (
    select 1 from public.seasons s where s.status = 'active' and s.powers);
  if p_balance > v.balance then
    if v_unburied then
      v_age := v_age * (v.balance + (p_balance - v.balance) * 0.5) / p_balance;
    else
      v_age := v_age * v.balance / p_balance; -- fresh tokens dilute seniority
    end if;
  end if;

  v_soldiers := floor(p_balance / p_units_per_soldier);
  v_force := case
    when v.is_excluded then 0
    else floor(v_soldiers * (1 + least(v_age, p_veteran_days) / p_veteran_days))::bigint
  end;

  select coalesce(sum(d.force), 0) into v_deployed from public.deployments d where d.wallet = p_wallet;

  if v_deployed > v_force then
    v_trimmed := true;
    v_ratio := v_force::numeric / v_deployed;
    with del as (
      delete from public.deployments d
      where d.wallet = p_wallet and floor(d.force * v_ratio) = 0
      returning d.cell_id
    ),
    upd as (
      update public.deployments d set force = floor(d.force * v_ratio)
      where d.wallet = p_wallet and floor(d.force * v_ratio) > 0
      returning d.cell_id
    )
    select array_agg(x.cell_id) into v_cells
    from (select del.cell_id from del union select upd.cell_id from upd) x;

    foreach v_cell in array coalesce(v_cells, '{}') loop
      perform public.recompute_cell(v_cell);
    end loop;

    select coalesce(sum(d.force), 0) into v_deployed from public.deployments d where d.wallet = p_wallet;
  end if;

  update public.players p
  set balance = p_balance,
      age_days = round(v_age, 4),
      age_updated_at = v_now,
      force = v_force,
      reserve = greatest(0, v_force - v_deployed),
      balance_synced_at = v_now
  where p.wallet = p_wallet;

  if p_balance is distinct from v.balance
     or not exists (select 1 from public.balance_history h where h.wallet = p_wallet) then
    insert into public.balance_history (wallet, balance, observed_at) values (p_wallet, p_balance, v_now);
  end if;

  return query select v_soldiers, v_force, greatest(0, v_force - v_deployed), v_deployed, round(v_age, 4), v_trimmed;
end;
$$;

create or replace function public.join_faction(
  p_wallet text,
  p_faction text,
  p_cap_pct numeric default 35,
  p_max_switches integer default 1,
  p_cap_min_total numeric default 500000
)
returns table (faction_id text, switched boolean, switches_left integer)
language plpgsql
set search_path = ''
as $$
declare
  v_player public.players;
  v_total numeric;
  v_banner numeric;
  v_cell bigint;
  v_open text[];
  v_has_season boolean;
  v_was_sealed boolean := false;
begin
  select * into v_player from public.players p where p.wallet = p_wallet for update;
  if not found then
    raise exception 'unknown_player';
  end if;
  if v_player.is_excluded then
    raise exception 'excluded_wallet';
  end if;
  if not exists (select 1 from public.factions f where f.id = p_faction) then
    raise exception 'unknown_banner';
  end if;

  -- rule 12: the Banners opened for the running season (or the next one planned)
  select s.open_factions, true into v_open, v_has_season from public.seasons s
  where s.status in ('active', 'scheduled') order by (s.status = 'active') desc, s.starts_at limit 1;
  if v_has_season and v_open is not null then
    if not (p_faction = any (v_open)) then
      raise exception 'banner_sealed';
    end if;
    v_was_sealed := v_player.faction_id is not null and not (v_player.faction_id = any (v_open));
  end if;

  if v_player.faction_id = p_faction then
    return query select p_faction, false, greatest(0, p_max_switches - v_player.faction_switches);
    return;
  end if;

  -- leaving a sealed Banner is free
  if v_player.faction_id is not null and not v_was_sealed and v_player.faction_switches >= p_max_switches then
    raise exception 'no_switch_left';
  end if;

  select coalesce(sum(p.force), 0) into v_total
  from public.players p where not p.is_excluded and p.faction_id is not null;
  select coalesce(sum(p.force), 0) into v_banner
  from public.players p where not p.is_excluded and p.faction_id = p_faction;
  if v_total >= p_cap_min_total and v_total > 0 and v_banner * 100 / v_total > p_cap_pct then
    raise exception 'banner_closed';
  end if;

  if v_player.faction_id is not null then
    for v_cell in
      with gone as (delete from public.deployments d where d.wallet = p_wallet returning d.cell_id)
      select distinct gone.cell_id from gone
    loop
      perform public.recompute_cell(v_cell);
    end loop;
  end if;

  update public.players p
  set faction_id = p_faction,
      reserve = p.force,
      faction_switches = p.faction_switches + case when v_player.faction_id is null or v_was_sealed then 0 else 1 end
  where p.wallet = p_wallet
  returning p.faction_switches into v_player.faction_switches;

  return query select p_faction, v_player.faction_id is not null and v_player.faction_id <> p_faction,
    greatest(0, p_max_switches - v_player.faction_switches);
end;
$$;

create or replace function public.game_action(
  p_wallet text,
  p_action text,            -- 'deploy' | 'withdraw' | 'move'
  p_x smallint,
  p_y smallint,
  p_amount bigint,
  p_to_x smallint default null,
  p_to_y smallint default null,
  p_max_per_cell bigint default 20000,
  p_cooldown_minutes integer default 60,
  p_units_per_soldier numeric default 1000000000, -- 1 000 tokens × 10^6
  p_serf_max_soldiers integer default 9
)
returns table (reserve bigint, owner_before text, owner_after text, to_owner_before text, to_owner_after text, locked_until timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_player public.players;
  v_season public.seasons;
  v_src public.cells;
  v_dst public.cells;
  v_target public.cells;
  v_dep public.deployments;
  v_deployed bigint;
  v_reserve bigint;
  v_rush boolean;
  v_lock timestamptz;
  v_src_owner_before text;
  v_dst_owner_before text;
  v_soldiers bigint;
  v_serf boolean;
  v_target_after text;
begin
  if p_action not in ('deploy', 'withdraw', 'move') then raise exception 'invalid_action'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount'; end if;

  select * into v_player from public.players p where p.wallet = p_wallet for update;
  if not found then raise exception 'unknown_player'; end if;
  if v_player.is_excluded then raise exception 'excluded_wallet'; end if;
  if v_player.faction_id is null then raise exception 'no_banner'; end if;
  v_soldiers := floor(v_player.balance / p_units_per_soldier);
  v_serf := v_soldiers between 1 and p_serf_max_soldiers;

  select * into v_season from public.seasons s
  where s.status = 'active' and now() >= s.starts_at and now() < s.ends_at;
  if not found then raise exception 'no_active_season'; end if;
  -- rule 12: a sealed Banner does not play this season
  if v_season.open_factions is not null and not (v_player.faction_id = any (v_season.open_factions)) then
    raise exception 'banner_sealed';
  end if;

  v_rush := exists (
    select 1 from public.events e
    where e.season_id = v_season.id and e.type = 'rush' and now() >= e.starts_at and now() < e.ends_at
  );
  v_lock := case when v_rush then now() else now() + make_interval(mins => p_cooldown_minutes) end;

  select * into v_src from public.cells c where c.season_id = v_season.id and c.x = p_x and c.y = p_y;
  if not found then raise exception 'unknown_cell'; end if;
  v_src_owner_before := v_src.owner_faction_id;

  select coalesce(sum(d.force), 0) into v_deployed from public.deployments d where d.wallet = p_wallet;
  v_reserve := greatest(0, v_player.force - v_deployed);

  if p_action in ('withdraw', 'move') then
    select * into v_dep from public.deployments d where d.wallet = p_wallet and d.cell_id = v_src.id for update;
    if not found or v_dep.force < p_amount then raise exception 'not_enough_here'; end if;
    if v_dep.locked_until > now() and not v_rush then raise exception 'ink_still_wet'; end if;
  end if;

  if p_action = 'deploy' then
    v_target := v_src;
    if v_reserve < p_amount then raise exception 'not_enough_reserve'; end if;
  elsif p_action = 'move' then
    if p_to_x is null or p_to_y is null then raise exception 'invalid_destination'; end if;
    select * into v_dst from public.cells c where c.season_id = v_season.id and c.x = p_to_x and c.y = p_to_y;
    if not found then raise exception 'unknown_cell'; end if;
    if v_dst.id = v_src.id then raise exception 'invalid_destination'; end if;
    v_dst_owner_before := v_dst.owner_faction_id;
    v_target := v_dst;
  end if;

  if p_action in ('deploy', 'move') then
    if v_target.kind = 'blocked' then raise exception 'river'; end if;
    if v_target.base_faction_id is not null and v_target.base_faction_id <> v_player.faction_id then
      raise exception 'impregnable';
    end if;
    if v_target.owner_faction_id is distinct from v_player.faction_id and not exists (
      select 1 from public.cells n
      where n.season_id = v_season.id
        and n.owner_faction_id = v_player.faction_id
        and abs(n.x - v_target.x) + abs(n.y - v_target.y) = 1
    ) then
      raise exception 'not_adjacent';
    end if;
    if coalesce((select d.force from public.deployments d where d.wallet = p_wallet and d.cell_id = v_target.id), 0)
       + p_amount > p_max_per_cell then
      raise exception 'cell_cap';
    end if;
    -- rule 12 (terrain): soldiers sent into a marsh stay twice as long (MARSH_COOLDOWN_FACTOR)
    if v_season.terrain and v_target.terrain = 'marsh' and not v_rush then
      v_lock := now() + make_interval(mins => p_cooldown_minutes * 2);
    end if;
  end if;

  if p_action in ('withdraw', 'move') then
    if v_dep.force = p_amount then
      delete from public.deployments d where d.wallet = p_wallet and d.cell_id = v_src.id;
    else
      update public.deployments d set force = d.force - p_amount where d.wallet = p_wallet and d.cell_id = v_src.id;
    end if;
  end if;

  if p_action in ('deploy', 'move') then
    insert into public.deployments (wallet, cell_id, season_id, force, locked_until)
    values (p_wallet, v_target.id, v_season.id, p_amount, v_lock)
    on conflict (wallet, cell_id) do update
      set force = public.deployments.force + excluded.force,
          locked_until = excluded.locked_until;
  end if;

  perform public.recompute_cell(v_src.id);
  if p_action = 'move' then perform public.recompute_cell(v_dst.id); end if;

  -- rule 12 (powers): soldiers sent onto a war horn's cell answer it
  if p_action in ('deploy', 'move') and v_season.powers then
    perform public.answer_war_horns(p_wallet, v_player.faction_id, v_target.id);
  end if;

  -- Forage: a Serf who turned an empty cell to their Banner is remembered on it (Renown bonus)
  if p_action in ('deploy', 'move') and v_target.owner_faction_id is null and v_serf then
    select c.owner_faction_id into v_target_after from public.cells c where c.id = v_target.id;
    if v_target_after = v_player.faction_id then
      update public.cells set forager_wallet = p_wallet where id = v_target.id;
    end if;
  end if;

  select coalesce(sum(d.force), 0) into v_deployed from public.deployments d where d.wallet = p_wallet;
  update public.players p set reserve = greatest(0, v_player.force - v_deployed) where p.wallet = p_wallet;

  return query select
    greatest(0, v_player.force - v_deployed),
    v_src_owner_before,
    (select c.owner_faction_id from public.cells c where c.id = v_src.id),
    v_dst_owner_before,
    case when p_action = 'move' then (select c.owner_faction_id from public.cells c where c.id = v_dst.id) end,
    case when p_action = 'withdraw' then null else v_lock end;
end;
$$;

-- ---------------------------------------------------------------------------
-- The Weekend Blitz (an event): a BLITZ_SIZE square zone, from Friday 17:00 to Sunday 17:00 UTC
-- (BLITZ_HOURS). The Renown won on its cells is ranked apart (blitz_scores); its three most
-- renowned are badged for ever (blitz_badges). Scheduled in /admin like the other events.
-- ---------------------------------------------------------------------------
alter type public.event_type add value if not exists 'blitz';

create table public.blitz_scores (
  event_id bigint not null references public.events (id) on delete cascade,
  wallet text not null references public.players (wallet) on delete cascade,
  faction_id text references public.factions (id),
  renown numeric(14, 2) not null default 0,
  primary key (event_id, wallet)
);
create index blitz_scores_rank on public.blitz_scores (event_id, renown desc);
create table public.blitz_badges (
  event_id bigint not null references public.events (id) on delete cascade,
  wallet text not null references public.players (wallet) on delete cascade,
  rank smallint not null check (rank between 1 and 3),
  faction_id text references public.factions (id),
  renown numeric(14, 2) not null,
  primary key (event_id, wallet)
);
create index blitz_badges_wallet on public.blitz_badges (wallet);
alter table public.blitz_scores enable row level security;
alter table public.blitz_badges enable row level security;
create policy "public read blitz_scores" on public.blitz_scores for select to anon, authenticated using (true);
create policy "public read blitz_badges" on public.blitz_badges for select to anon, authenticated using (true);
grant select on public.blitz_scores, public.blitz_badges to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.blitz_scores, public.blitz_badges from anon, authenticated;

-- admin_schedule_event, with the Blitz: Friday 17:00 UTC, BLITZ_HOURS long, within the season,
-- one a week
drop function public.admin_schedule_event(public.event_type, integer, integer, timestamptz, integer, integer, integer, integer, integer, integer, integer);
create function public.admin_schedule_event(
  p_type public.event_type,
  p_x integer,
  p_y integer,
  p_starts_at timestamptz,
  p_notice_hours integer default 6,
  p_tithe_size integer default 3,
  p_tithe_hours integer default 24,
  p_plague_size integer default 4,
  p_rush_hours integer default 1,
  p_grid_w integer default 48,
  p_grid_h integer default 30,
  p_blitz_size integer default 6,
  p_blitz_hours integer default 48
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_s public.seasons;
  v_type text := p_type::text;
  v_size integer;
  v_end timestamptz;
  v_id bigint;
begin
  if p_starts_at <> date_trunc('hour', p_starts_at) then
    raise exception 'not_on_the_hour';
  end if;
  if p_starts_at < now() + make_interval(hours => p_notice_hours) then
    raise exception 'too_soon';
  end if;
  select * into v_s from public.seasons s
  where s.status in ('active', 'scheduled') and p_starts_at >= s.starts_at and p_starts_at < s.ends_at
  order by s.starts_at limit 1;
  if not found then
    raise exception 'outside_season';
  end if;

  v_size := case v_type when 'tithe' then p_tithe_size when 'plague' then p_plague_size when 'blitz' then p_blitz_size else null end;
  v_end := case v_type
    when 'tithe' then p_starts_at + make_interval(hours => p_tithe_hours)
    when 'rush' then p_starts_at + make_interval(hours => p_rush_hours)
    when 'blitz' then p_starts_at + make_interval(hours => p_blitz_hours)
    else p_starts_at end;

  if v_size is not null and (p_x is null or p_y is null or p_x < 0 or p_y < 0
                             or p_x + v_size > p_grid_w or p_y + v_size > p_grid_h) then
    raise exception 'zone_off_map';
  end if;

  if v_type = 'tithe' and exists (
    select 1 from public.events e where e.season_id = v_s.id and e.type::text = 'tithe'
      and date_trunc('day', e.starts_at at time zone 'UTC') = date_trunc('day', p_starts_at at time zone 'UTC')
  ) then
    raise exception 'one_tithe_per_day';
  end if;
  if v_type = 'plague' and exists (select 1 from public.events e where e.season_id = v_s.id and e.type::text = 'plague') then
    raise exception 'one_plague_per_season';
  end if;
  if v_type = 'rush' and exists (
    select 1 from public.events e where e.season_id = v_s.id and e.type::text = 'rush'
      and date_trunc('week', e.starts_at at time zone 'UTC') = date_trunc('week', p_starts_at at time zone 'UTC')
  ) then
    raise exception 'one_rush_per_week';
  end if;
  if v_type = 'blitz' then
    if extract(isodow from p_starts_at at time zone 'UTC') <> 5 or extract(hour from p_starts_at at time zone 'UTC') <> 17 then
      raise exception 'not_friday_17_utc';
    end if;
    if v_end > v_s.ends_at then
      raise exception 'outside_season';
    end if;
    if exists (select 1 from public.events e where e.season_id = v_s.id and e.type::text = 'blitz'
               and date_trunc('week', e.starts_at at time zone 'UTC') = date_trunc('week', p_starts_at at time zone 'UTC')) then
      raise exception 'one_blitz_per_week';
    end if;
  end if;

  insert into public.events (season_id, type, zone_x, zone_y, zone_w, zone_h, announced_at, starts_at, ends_at)
  values (v_s.id, p_type,
          case when v_size is null then null else p_x end,
          case when v_size is null then null else p_y end,
          v_size, v_size, now(), p_starts_at, v_end)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fortress names (rule 12, with terrain). Each hour the Renown won on a fortress is kept per
-- player (fortress_renown). At the knell, the player who won the most Renown on a fortress (time
-- held × share of the force) may name it; the admin approves the name, which the fortress then
-- bears in the seasons after (until it is named again).
-- ---------------------------------------------------------------------------
create table public.fortress_renown (
  season_id bigint not null references public.seasons (id) on delete cascade,
  cell_id bigint not null references public.cells (id) on delete cascade,
  wallet text not null references public.players (wallet) on delete cascade,
  renown numeric(14, 2) not null default 0,
  primary key (season_id, cell_id, wallet)
);
alter table public.fortress_renown enable row level security;
revoke all on public.fortress_renown from anon, authenticated;

create table public.fortress_names (
  season_id bigint not null references public.seasons (id) on delete cascade,
  x smallint not null,
  y smallint not null,
  wallet text not null references public.players (wallet) on delete cascade,
  name text not null check (char_length(name) between 3 and 24),
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  proposed_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (season_id, x, y)
);
alter table public.fortress_names enable row level security;
-- only approved names are public
create policy "public read approved fortress_names" on public.fortress_names for select to anon, authenticated
  using (status = 'approved');
grant select on public.fortress_names to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.fortress_names from anon, authenticated;

-- who names each fortress of a season: the most Renown won on it, the wallet breaking a tie
create or replace function public.fortress_namers(p_season bigint)
returns table (x smallint, y smallint, wallet text, renown numeric)
language sql
stable
set search_path = ''
as $$
  select distinct on (c.x, c.y) c.x, c.y, fr.wallet, fr.renown
  from public.fortress_renown fr
  join public.cells c on c.id = fr.cell_id
  join public.players p on p.wallet = fr.wallet
  where fr.season_id = p_season and not p.is_excluded and fr.renown > 0
  order by c.x, c.y, fr.renown desc, fr.wallet;
$$;

-- the namer proposes (or changes, until approved) the name of a fortress of the last season over
create or replace function public.propose_fortress_name(p_wallet text, p_x smallint, p_y smallint, p_name text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_season bigint;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  select s.id into v_season from public.seasons s where s.status = 'ended' and s.number > 0
  order by s.number desc limit 1;
  if v_season is null then raise exception 'no_fortress_to_name'; end if;
  if not exists (select 1 from public.fortress_namers(v_season) n where n.x = p_x and n.y = p_y and n.wallet = p_wallet) then
    raise exception 'not_your_fortress';
  end if;
  if char_length(v_name) not between 3 and 24 or v_name !~ '^[A-Za-zÀ-ÖØ-öø-ÿ'' -]+$' then
    raise exception 'invalid_fortress_name';
  end if;
  if exists (select 1 from public.fortress_names f where f.season_id = v_season and f.x = p_x and f.y = p_y and f.status = 'approved') then
    raise exception 'already_named';
  end if;
  insert into public.fortress_names (season_id, x, y, wallet, name)
  values (v_season, p_x, p_y, p_wallet, v_name)
  on conflict (season_id, x, y) do update
    set name = excluded.name, wallet = excluded.wallet, status = 'proposed', proposed_at = now(), decided_at = null;
end;
$$;

create or replace function public.admin_decide_fortress_name(p_season bigint, p_x smallint, p_y smallint, p_approve boolean)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.fortress_names f
  set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
  where f.season_id = p_season and f.x = p_x and f.y = p_y and f.status = 'proposed';
  if not found then raise exception 'name_not_pending'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- War horns (rule 12, with powers). A King sounds the horn over a cell, at most once every
-- HORN_COOLDOWN_HOURS for his Banner. If `needed` members of his Banner (HORN_RALLY_MIN, or
-- HORN_RALLY_PCT of its active members if fewer; never under 2) deploy or move onto it within
-- HORN_RALLY_MINUTES, the horn is answered: from the next full hour, for HORN_HOURS scored hours,
-- the cell scores ×HORN_MULTIPLIER for that Banner whenever it holds it.
-- ---------------------------------------------------------------------------
create table public.war_horns (
  id bigint generated always as identity primary key,
  season_id bigint not null references public.seasons (id) on delete cascade,
  faction_id text not null references public.factions (id),
  wallet text not null,
  cell_id bigint not null references public.cells (id) on delete cascade,
  blown_at timestamptz not null default now(),
  needed integer not null check (needed > 0),
  rallied integer not null default 0,
  answered_at timestamptz,
  doubles_from timestamptz,
  doubles_until timestamptz
);
create index war_horns_by_banner on public.war_horns (season_id, faction_id, blown_at desc);
create index war_horns_by_cell on public.war_horns (cell_id);
alter table public.war_horns enable row level security;
create policy "public read war_horns" on public.war_horns for select to anon, authenticated using (true);
grant select on public.war_horns to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.war_horns from anon, authenticated;
-- the map reloads when a horn sounds or is answered
alter publication supabase_realtime add table public.war_horns;

-- who answered (server only: no policy)
create table public.war_horn_rallies (
  horn_id bigint not null references public.war_horns (id) on delete cascade,
  wallet text not null,
  primary key (horn_id, wallet)
);
alter table public.war_horn_rallies enable row level security;
revoke all on public.war_horn_rallies from anon, authenticated;

-- how many must answer: HORN_RALLY_MIN, or HORN_RALLY_PCT of the active members if fewer, at least 2
create or replace function public.horn_needed(p_active integer, p_min integer default 5, p_pct numeric default 0.2)
returns integer
language sql
immutable
set search_path = ''
as $$
  select greatest(2, least(p_min, ceil(p_pct * greatest(p_active, 0))::integer));
$$;

-- a horn answered for this Banner doubles this cell during this scored hour
create or replace function public.horn_doubles(p_cell bigint, p_faction text, p_hour timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.war_horns h
                 where h.cell_id = p_cell and h.faction_id = p_faction
                   and h.doubles_from <= p_hour and h.doubles_until > p_hour);
$$;

create or replace function public.blow_war_horn(
  p_wallet text,
  p_x smallint,
  p_y smallint,
  p_cooldown_hours integer default 6,
  p_rally_min integer default 5,
  p_rally_pct numeric default 0.2
)
returns table (horn_id bigint, needed integer, blown_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_player public.players;
  v_season public.seasons;
  v_cell public.cells;
  v_king text;
  v_active integer;
  v_needed integer;
  v_id bigint;
begin
  select * into v_player from public.players p where p.wallet = p_wallet for update;
  if not found then raise exception 'unknown_player'; end if;
  if v_player.is_excluded then raise exception 'excluded_wallet'; end if;
  if v_player.faction_id is null then raise exception 'no_banner'; end if;

  select * into v_season from public.seasons s
  where s.status = 'active' and now() >= s.starts_at and now() < s.ends_at;
  if not found then raise exception 'no_active_season'; end if;
  if not v_season.powers then raise exception 'no_horns'; end if;
  if v_season.open_factions is not null and not (v_player.faction_id = any (v_season.open_factions)) then
    raise exception 'banner_sealed';
  end if;

  -- one horn at a time per Banner
  perform pg_advisory_xact_lock(hashtext('war_horn:' || v_player.faction_id));
  -- the King: the largest holder of the Banner (as the Monk names him)
  select p.wallet into v_king from public.players p
  where p.faction_id = v_player.faction_id and not p.is_excluded and p.balance > 0
  order by p.balance desc, p.wallet limit 1;
  if v_king is distinct from p_wallet then raise exception 'not_king'; end if;

  select * into v_cell from public.cells c where c.season_id = v_season.id and c.x = p_x and c.y = p_y;
  if not found then raise exception 'unknown_cell'; end if;
  if v_cell.kind = 'blocked' then raise exception 'river'; end if;
  if v_cell.base_faction_id is not null then raise exception 'impregnable'; end if;

  if exists (select 1 from public.war_horns h
             where h.season_id = v_season.id and h.faction_id = v_player.faction_id
               and h.blown_at > now() - make_interval(hours => p_cooldown_hours)) then
    raise exception 'horn_cooldown';
  end if;

  -- active members: those with soldiers on the map this season
  select count(distinct d.wallet) into v_active
  from public.deployments d join public.players p on p.wallet = d.wallet
  where d.season_id = v_season.id and p.faction_id = v_player.faction_id and not p.is_excluded and d.force > 0;
  v_needed := public.horn_needed(v_active, p_rally_min, p_rally_pct);

  insert into public.war_horns (season_id, faction_id, wallet, cell_id, needed)
  values (v_season.id, v_player.faction_id, p_wallet, v_cell.id, v_needed)
  returning id into v_id;
  return query select v_id, v_needed, now();
end;
$$;

-- a member who deploys or moves onto a horn's cell within the hour answers it (from game_action)
create or replace function public.answer_war_horns(p_wallet text, p_faction text, p_cell bigint, p_rally_minutes integer default 60)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.war_horn_rallies (horn_id, wallet)
  select h.id, p_wallet from public.war_horns h
  where h.cell_id = p_cell and h.faction_id = p_faction and h.wallet <> p_wallet
    and h.answered_at is null and h.blown_at > now() - make_interval(mins => p_rally_minutes)
  on conflict do nothing;
  update public.war_horns h
  set rallied = (select count(*) from public.war_horn_rallies r where r.horn_id = h.id)
  where h.cell_id = p_cell and h.faction_id = p_faction
    and h.answered_at is null and h.blown_at > now() - make_interval(mins => p_rally_minutes);
  -- answered: the next HORN_HOURS (6) scored hours count double
  update public.war_horns h
  set answered_at = now(),
      doubles_from = date_trunc('hour', now()) + interval '1 hour',
      doubles_until = date_trunc('hour', now()) + interval '7 hours'
  where h.cell_id = p_cell and h.faction_id = p_faction
    and h.answered_at is null and h.blown_at > now() - make_interval(mins => p_rally_minutes)
    and h.rallied >= h.needed;
end;
$$;

create or replace function public.score_tick(
  p_tick timestamptz,
  p_units_per_soldier numeric default 1000000000, -- 1 000 tokens × 10^6 (config/game.ts)
  p_veteran_days numeric default 30,
  p_cell_points integer default 1,
  p_bonus_points integer default 3,
  p_tithe_multiplier integer default 3,
  p_dim_threshold bigint default 10000,
  p_outsider_multiplier numeric default 1.5,
  p_forage_renown numeric default 1
)
returns table (faction_id text, points numeric)
language plpgsql
set search_path = ''
as $$
declare
  v_hour timestamptz := date_trunc('hour', p_tick) - interval '1 hour';
  v_end timestamptz := date_trunc('hour', p_tick);
  v_season bigint;
  v_low numeric;
  v_high numeric;
  v_prev jsonb;
  v_kings jsonb;
  v_powers boolean;
  v_terrain boolean;
  v_leader text;
  v_ruins text;
  v_open text[];
  -- KING_BOUNTY_RENOWN (config/game.ts): shared by those who take a King's cell
  v_bounty_renown constant numeric := 50;
begin
  select s.id, s.powers, s.terrain, s.open_factions into v_season, v_powers, v_terrain, v_open from public.seasons s
  where s.status = 'active' and v_hour >= s.starts_at and v_hour < s.ends_at;
  if v_season is null then
    return;
  end if;

  if exists (select 1 from public.score_ticks t where t.season_id = v_season and t.hour = v_hour) then
    return query select t.faction_id, t.points from public.score_ticks t
      where t.season_id = v_season and t.hour = v_hour order by t.faction_id;
    return;
  end if;

  drop table if exists wg_min, wg_eff, wg_cells, wg_share, wg_cell_renown, wg_renown, wg_forage, wg_raided, wg_bounty, wg_bounty_renown;

  -- 1. lowest (raw) force of each player during the hour
  create temp table wg_min on commit drop as
  with bal as (
    select p.wallet, p.faction_id, p.is_excluded, p.age_days, p.age_updated_at,
      coalesce((select h.balance from public.balance_history h
                where h.wallet = p.wallet and h.observed_at <= v_hour
                order by h.observed_at desc limit 1), 0) as at_start,
      (select min(h.balance) from public.balance_history h
       where h.wallet = p.wallet and h.observed_at > v_hour and h.observed_at < v_end) as min_inside
    from public.players p
    where p.faction_id is not null
  )
  select b.wallet, b.faction_id,
    case when b.is_excluded then 0
    else floor(
      floor(least(b.at_start, coalesce(b.min_inside, b.at_start)) / p_units_per_soldier)
      * (1 + least(greatest(0, b.age_days + extract(epoch from (v_end - b.age_updated_at)) / 86400.0), p_veteran_days) / p_veteran_days)
    ) end::bigint as force_min,
    coalesce((select sum(d.force) from public.deployments d where d.wallet = b.wallet and d.season_id = v_season), 0)::bigint as deployed
  from bal b;

  -- 2. what each deployment is worth for this hour (raw)
  create temp table wg_eff on commit drop as
  select d.cell_id, m.wallet, m.faction_id,
    d.force * least(1, m.force_min::numeric / nullif(m.deployed, 0)) as force
  from public.deployments d
  join wg_min m on m.wallet = d.wallet
  where d.season_id = v_season and m.deployed > 0;

  -- rule 12 (powers): the season's leader before this hour (the Wretches' uprising)
  v_leader := case when v_powers then public.season_leader(v_season, v_hour) end;

  -- 3. every cell: its points and its owner at the full hour, from the lowest forces, with the
  --    diminishing rule applied to each Banner's total on the cell, then the fortress and the
  --    uprising (banner_strength; the defender is the holder on the live map)
  create temp table wg_cells on commit drop as
  with raw as (
    select e.cell_id, e.faction_id, floor(sum(e.force))::bigint as total
    from wg_eff e where e.force > 0 group by e.cell_id, e.faction_id
  ),
  strength as (
    select r.cell_id, r.faction_id,
      public.banner_strength(
        r.total, r.faction_id, c.owner_faction_id, c.terrain, v_leader,
        v_leader is not null and (c.owner_faction_id = v_leader or exists (
          select 1 from raw r2 where r2.cell_id = r.cell_id and r2.faction_id = v_leader and r2.total > 0)),
        coalesce(v_powers, false), coalesce(v_terrain, false), p_dim_threshold) as force
    from raw r join public.cells c on c.id = r.cell_id
    where r.total > 0
  ),
  top as (
    select s.cell_id, max(s.force) as f1 from strength s where s.force > 0 group by s.cell_id
  ),
  leaders as (
    select s.cell_id, array_agg(s.faction_id) as tied
    from strength s join top t on t.cell_id = s.cell_id and s.force = t.f1
    group by s.cell_id
  )
  select c.id as cell_id, c.forager_wallet, c.terrain, c.kind = 'bonus' as watchtower, c.base_faction_id,
    coalesce(
      c.base_faction_id,
      case
        when l.tied is null then null
        when array_length(l.tied, 1) = 1 then l.tied[1]
        when c.owner_faction_id = any (l.tied) then c.owner_faction_id
        else null
      end
    ) as owner,
    (case when c.base_faction_id is not null then 0
          when c.kind = 'bonus' then p_bonus_points
          else p_cell_points end)
      * (case when exists (
           select 1 from public.events ev
           where ev.season_id = v_season and ev.type = 'tithe'
             and ev.starts_at <= v_hour and ev.ends_at > v_hour
             and c.x >= ev.zone_x and c.x < ev.zone_x + ev.zone_w
             and c.y >= ev.zone_y and c.y < ev.zone_y + ev.zone_h
         ) then p_tithe_multiplier else 1 end) as points
  from public.cells c
  left join leaders l on l.cell_id = c.id
  where c.season_id = v_season and c.kind <> 'blocked';

  -- 4. holding time: the hour cut at every change of owner. Earlier stretches go to who held the
  --    cell; the last stretch (up to the full hour) to the owner from the lowest forces (step 3).
  create temp table wg_share on commit drop as
  with marks as (
    select wc.cell_id, v_hour as t, 0::bigint as seq,
      (select h.owner_faction_id from public.cell_holds h
       where h.cell_id = wc.cell_id and h.since <= v_hour order by h.since desc, h.id desc limit 1) as owner
    from wg_cells wc
    union all
    select h.cell_id, h.since, h.id, h.owner_faction_id
    from public.cell_holds h join wg_cells wc on wc.cell_id = h.cell_id
    where h.since > v_hour and h.since < v_end
  ),
  seg as (
    select m.cell_id, m.owner, m.t,
      lead(m.t, 1, v_end) over (partition by m.cell_id order by m.t, m.seq) as t_end,
      row_number() over (partition by m.cell_id order by m.t desc, m.seq desc) as from_last
    from marks m
  )
  select s.cell_id, case when s.from_last = 1 then wc.owner else s.owner end as owner,
    sum(extract(epoch from (s.t_end - s.t)) / 3600.0) as frac
  from seg s join wg_cells wc on wc.cell_id = s.cell_id
  group by s.cell_id, case when s.from_last = 1 then wc.owner else s.owner end;

  -- rule 12 (powers): the Knaves' raid — a cell they took during the hour scores the whole hour for them
  if v_powers then
    create temp table wg_raided on commit drop as
    select wc.cell_id from wg_cells wc
    where wc.base_faction_id is null and wc.owner = 'knaves'
      and (select h.owner_faction_id from public.cell_holds h
           where h.cell_id = wc.cell_id and h.since <= v_hour order by h.since desc, h.id desc limit 1)
          is distinct from 'knaves';
    delete from wg_share sh where sh.cell_id in (select r.cell_id from wg_raided r);
    insert into wg_share (cell_id, owner, frac) select r.cell_id, 'knaves', 1 from wg_raided r;
  end if;

  -- rule 12 (terrain): the Banner holding every ruin at the full hour
  if v_terrain then
    select min(wc.owner) into v_ruins from wg_cells wc where wc.terrain = 'ruins'
    having count(*) > 0 and count(*) = count(wc.owner) and count(distinct wc.owner) = 1;
  end if;

  -- rule 12 (powers): the Kings' bounties, posted by the last tick (the cell where each King had
  --    the most soldiers). One is claimed when that cell, held by the King's Banner at the start of
  --    the hour, is held by another Banner at the full hour.
  select m.facts into v_prev from public.monk_chronicle m
  where m.season_id = v_season order by m.hour desc limit 1;
  create temp table wg_bounty on commit drop as
  select wc.cell_id, b ->> 'faction' as king_faction, b ->> 'wallet' as king, wc.owner as taker
  from jsonb_array_elements(
    case when v_powers and (v_prev ->> 'hour')::timestamptz = v_hour - interval '1 hour'
         then coalesce(v_prev -> 'bounties', '[]'::jsonb) else '[]'::jsonb end) b
  join wg_cells wc on wc.cell_id = (b ->> 'cell')::bigint
  where wc.base_faction_id is null and wc.owner is not null and wc.owner <> b ->> 'faction'
    and (select h.owner_faction_id from public.cell_holds h
         where h.cell_id = wc.cell_id and h.since <= v_hour order by h.since desc, h.id desc limit 1) = b ->> 'faction';
  -- its Renown, shared among the takers on the cell by force
  create temp table wg_bounty_renown on commit drop as
  select e.wallet, sum(v_bounty_renown * e.force / tot.force) as gain
  from wg_bounty b
  join wg_eff e on e.cell_id = b.cell_id and e.faction_id = b.taker and e.force > 0
  join (select e2.cell_id, e2.faction_id, sum(e2.force) as force from wg_eff e2 group by e2.cell_id, e2.faction_id) tot
    on tot.cell_id = b.cell_id and tot.faction_id = b.taker and tot.force > 0
  group by e.wallet;

  -- 5. Banner points; the last Banner of the season so far scores ×p_outsider_multiplier
  --    (all the Banners tied last; nobody when every Banner is level)
  --    (rule 12: among the open Banners only — a sealed Banner is never the outsider)
  select min(x.pts), max(x.pts) into v_low, v_high
  from (select f.id, coalesce(sum(t.points), 0) as pts
        from public.factions f
        left join public.score_ticks t on t.faction_id = f.id and t.season_id = v_season and t.hour < v_hour
        where v_open is null or f.id = any (v_open)
        group by f.id) x;

  insert into public.score_ticks (season_id, faction_id, hour, points)
  select v_season, f.id, v_hour,
    round(coalesce(sum(public.cell_points_for(wc.points, f.id, wc.terrain, wc.watchtower, v_ruins,
                                              coalesce(v_powers, false), coalesce(v_terrain, false))
                       * (case when v_powers and public.horn_doubles(wc.cell_id, f.id, v_hour) then 2 else 1 end) -- HORN_MULTIPLIER
                       * sh.frac), 0)
          * (case when v_low < v_high and coalesce(prev.pts, 0) = v_low and (v_open is null or f.id = any (v_open))
                  then p_outsider_multiplier else 1 end), 2)
  from public.factions f
  left join wg_share sh on sh.owner = f.id
  left join wg_cells wc on wc.cell_id = sh.cell_id
  left join (select t.faction_id, sum(t.points) as pts from public.score_ticks t
             where t.season_id = v_season and t.hour < v_hour group by t.faction_id) prev on prev.faction_id = f.id
  group by f.id, prev.pts;

  -- 6. Renown: a cell's time-weighted points shared among its holder's members on it (per cell,
  --    then per wallet; the Weekend Blitz reads it per cell)
  create temp table wg_cell_renown on commit drop as
  select e.cell_id, e.wallet, e.faction_id,
    public.cell_points_for(wc.points, e.faction_id, wc.terrain, wc.watchtower, v_ruins,
                           coalesce(v_powers, false), coalesce(v_terrain, false))
      * (case when v_powers and public.horn_doubles(wc.cell_id, e.faction_id, v_hour) then 2 else 1 end)
      * sh.frac * e.force / tot.force as gain
  from wg_eff e
  join wg_share sh on sh.cell_id = e.cell_id and sh.owner = e.faction_id
  join wg_cells wc on wc.cell_id = e.cell_id
  join (select e2.cell_id, e2.faction_id, sum(e2.force) as force from wg_eff e2 group by e2.cell_id, e2.faction_id) tot
    on tot.cell_id = e.cell_id and tot.faction_id = e.faction_id and tot.force > 0
  where e.force > 0 and wc.points > 0;
  create temp table wg_renown on commit drop as
  select r.wallet, sum(r.gain) as gain from wg_cell_renown r group by r.wallet;

  -- rule 12 (terrain): the Renown won on each fortress, per player (who names it at the knell)
  if v_terrain then
    insert into public.fortress_renown as fr (season_id, cell_id, wallet, renown)
    select v_season, r.cell_id, r.wallet, round(sum(r.gain), 2)
    from wg_cell_renown r join wg_cells wc on wc.cell_id = r.cell_id
    where wc.terrain = 'fortress'
    group by r.cell_id, r.wallet
    having round(sum(r.gain), 2) > 0
    on conflict (season_id, cell_id, wallet) do update set renown = fr.renown + excluded.renown;
  end if;

  -- the Weekend Blitz: the Renown won on its zone, ranked apart (bounties and Forage aside)
  insert into public.blitz_scores as bs (event_id, wallet, faction_id, renown)
  select ev.id, r.wallet, r.faction_id, round(sum(r.gain), 2)
  from public.events ev
  join public.cells c on c.season_id = ev.season_id
    and c.x >= ev.zone_x and c.x < ev.zone_x + ev.zone_w and c.y >= ev.zone_y and c.y < ev.zone_y + ev.zone_h
  join wg_cell_renown r on r.cell_id = c.id
  where ev.season_id = v_season and ev.type::text = 'blitz' and ev.starts_at <= v_hour and ev.ends_at > v_hour
  group by ev.id, r.wallet, r.faction_id
  having round(sum(r.gain), 2) > 0
  on conflict (event_id, wallet) do update set renown = bs.renown + excluded.renown, faction_id = excluded.faction_id;
  -- its last hour: the three most renowned are badged for ever (excluded wallets never)
  insert into public.blitz_badges (event_id, wallet, rank, faction_id, renown)
  select x.event_id, x.wallet, x.rank, x.faction_id, x.renown from (
    select bs.event_id, bs.wallet, bs.faction_id, bs.renown,
      row_number() over (partition by bs.event_id order by bs.renown desc, bs.wallet) as rank
    from public.blitz_scores bs
    join public.events ev on ev.id = bs.event_id
    join public.players p on p.wallet = bs.wallet
    where ev.season_id = v_season and ev.type::text = 'blitz' and ev.ends_at = v_end
      and not p.is_excluded and bs.renown > 0) x
  where x.rank <= 3
  on conflict do nothing;

  -- 7. Forage: a forager still on its cell, the cell held by its Banner at the full hour
  create temp table wg_forage on commit drop as
  select wc.forager_wallet as wallet, count(*) * p_forage_renown as gain
  from wg_cells wc
  join wg_eff e on e.cell_id = wc.cell_id and e.wallet = wc.forager_wallet and e.force > 0
  where wc.forager_wallet is not null and wc.owner = e.faction_id
  group by wc.forager_wallet;

  insert into public.player_scores as ps (season_id, wallet, renown, forage_renown)
  select v_season, x.wallet, round(sum(x.renown), 2), round(sum(x.forage), 2)
  from (select r.wallet, r.gain as renown, 0 as forage from wg_renown r
        union all
        select f.wallet, f.gain, f.gain from wg_forage f
        union all
        select b.wallet, b.gain, 0 from wg_bounty_renown b) x
  group by x.wallet
  having round(sum(x.renown), 2) > 0
  on conflict (season_id, wallet) do update
    set renown = ps.renown + excluded.renown, forage_renown = ps.forage_renown + excluded.forage_renown;

  -- 8. the Monk's facts for this hour (real data only; v_prev was read above)

  select coalesce(jsonb_object_agg(k.faction_id, k.wallet), '{}'::jsonb) into v_kings
  from (select distinct on (p.faction_id) p.faction_id, p.wallet
        from public.players p
        where p.faction_id is not null and not p.is_excluded and p.balance > 0
        order by p.faction_id, p.balance desc, p.wallet) k;

  insert into public.monk_chronicle (season_id, hour, facts)
  select v_season, v_hour, jsonb_build_object(
    'hour', v_hour,
    -- cells each Banner took this hour (from anyone, or empty land)
    'taken', coalesce((select jsonb_object_agg(x.owner_faction_id, x.n) from (
        select h.owner_faction_id, count(*) as n from public.cell_holds h
        join public.cells c on c.id = h.cell_id and c.base_faction_id is null
        where h.season_id = v_season and h.since > v_hour and h.since < v_end and h.owner_faction_id is not null
        group by h.owner_faction_id) x), '{}'::jsonb),
    -- battles: a cell taken from another Banner, [winner, loser, count]
    'battles', coalesce((select jsonb_agg(jsonb_build_array(x.owner_faction_id, x.prev_faction_id, x.n) order by x.n desc, x.owner_faction_id) from (
        select h.owner_faction_id, h.prev_faction_id, count(*) as n from public.cell_holds h
        where h.season_id = v_season and h.since > v_hour and h.since < v_end
          and h.owner_faction_id is not null and h.prev_faction_id is not null
          and h.owner_faction_id <> h.prev_faction_id
        group by h.owner_faction_id, h.prev_faction_id) x), '[]'::jsonb),
    'points', (select jsonb_object_agg(t.faction_id, t.points) from public.score_ticks t
               where t.season_id = v_season and t.hour = v_hour),
    'outsider', case when v_low < v_high then
        (select jsonb_agg(x.id order by x.id) from (
          select f.id from public.factions f
          left join public.score_ticks t on t.faction_id = f.id and t.season_id = v_season and t.hour < v_hour
          where v_open is null or f.id = any (v_open)
          group by f.id having coalesce(sum(t.points), 0) = v_low) x)
      else '[]'::jsonb end,
    'best', (select jsonb_build_object('wallet', r.wallet, 'faction', p.faction_id, 'renown', round(r.gain, 2))
             from wg_renown r join public.players p on p.wallet = r.wallet
             where not p.is_excluded and r.gain > 0
             order by r.gain desc, r.wallet limit 1),
    'kings', v_kings,
    -- a new King: the largest holder of a Banner changed since the last chronicled hour
    'new_kings', case when v_prev is null then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('faction', k.key, 'wallet', k.value #>> '{}') order by k.key)
        from jsonb_each(v_kings) k
        where (v_prev -> 'kings' ->> k.key) is distinct from (k.value #>> '{}')), '[]'::jsonb) end,
    'leader', (select jsonb_build_object('faction', x.faction_id, 'points', x.pts) from (
        select t.faction_id, sum(t.points) as pts from public.score_ticks t
        where t.season_id = v_season group by t.faction_id
        order by sum(t.points) desc, t.faction_id limit 1) x where x.pts > 0),
    -- rule 12 (powers): bounties claimed this hour, and the ones posted for the next hour
    -- the Weekend Blitz that ended with this hour: its three badged
    'blitz_podium', coalesce((select jsonb_agg(jsonb_build_object('wallet', b.wallet, 'faction', b.faction_id, 'rank', b.rank, 'renown', b.renown) order by b.rank)
        from public.blitz_badges b join public.events ev on ev.id = b.event_id
        where ev.season_id = v_season and ev.ends_at = v_end), '[]'::jsonb),
    -- war horns answered this hour
    'horns', coalesce((select jsonb_agg(jsonb_build_object('faction', h.faction_id, 'x', c.x, 'y', c.y, 'rallied', h.rallied,
        'hours', round(extract(epoch from (h.doubles_until - h.doubles_from)) / 3600)) order by h.id)
        from public.war_horns h join public.cells c on c.id = h.cell_id
        where h.season_id = v_season and h.answered_at >= v_hour and h.answered_at < v_end), '[]'::jsonb),
    'bounty_claims', coalesce((select jsonb_agg(jsonb_build_object('faction', b.taker, 'from', b.king_faction,
        'king', b.king, 'x', c.x, 'y', c.y, 'renown', v_bounty_renown) order by b.king_faction)
        from wg_bounty b join public.cells c on c.id = b.cell_id), '[]'::jsonb),
    'bounties', case when v_powers then coalesce((
        select jsonb_agg(jsonb_build_object('faction', k.key, 'wallet', k.value #>> '{}', 'cell', bc.id, 'x', bc.x, 'y', bc.y) order by k.key)
        from jsonb_each(v_kings) k
        cross join lateral (
          select c.id, c.x, c.y from public.deployments d
          join public.cells c on c.id = d.cell_id and c.base_faction_id is null
          where d.wallet = k.value #>> '{}' and d.season_id = v_season and d.force > 0
          order by d.force desc, c.id limit 1) bc
        where v_open is null or k.key = any (v_open)), '[]'::jsonb) else '[]'::jsonb end
  )
  on conflict (season_id, hour) do nothing;

  return query select t.faction_id, t.points from public.score_ticks t
    where t.season_id = v_season and t.hour = v_hour order by t.faction_id;
end;
$$;

-- admin_create_season: planned with its rules (powers, terrain, open Banners)
drop function public.admin_create_season(text, timestamptz, integer);
create function public.admin_create_season(
  p_name text,
  p_starts_at timestamptz,
  p_season_days integer default 14,
  p_powers boolean default false,
  p_terrain boolean default false,
  p_open_factions text[] default null
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_id bigint;
  v_from bigint;
begin
  if exists (select 1 from public.seasons s where s.status in ('active', 'scheduled')) then
    raise exception 'season_exists';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 3 and 60 then
    raise exception 'invalid_name';
  end if;
  if extract(isodow from p_starts_at at time zone 'UTC') <> 1
     or p_starts_at <> date_trunc('day', p_starts_at at time zone 'UTC') at time zone 'UTC' + interval '17 hours' then
    raise exception 'not_monday_17_utc';
  end if;
  if p_starts_at < date_trunc('hour', now()) - interval '7 days' then
    raise exception 'start_in_the_past';
  end if;
  select s.id into v_from from public.seasons s order by s.number desc limit 1;
  if v_from is null then
    raise exception 'no_layout';
  end if;
  if p_open_factions is not null and (
       cardinality(p_open_factions) < 2
       or exists (select 1 from unnest(p_open_factions) f where f not in (select x.id from public.factions x))) then
    raise exception 'invalid_banners';
  end if;
  insert into public.seasons (number, name, starts_at, ends_at, status, powers, terrain, open_factions)
  values ((select max(s.number) + 1 from public.seasons s), trim(p_name), p_starts_at,
          p_starts_at + make_interval(days => p_season_days), 'scheduled', p_powers, p_terrain, p_open_factions)
  returning id into v_id;
  perform public.copy_season_cells(v_from, v_id);
  perform public.season_tick(now()); -- opens it at once if its hour has come
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Server only
-- ---------------------------------------------------------------------------
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.season_leader(bigint, timestamptz)',
    'public.banner_strength(bigint, text, text, text, text, boolean, boolean, boolean, bigint)',
    'public.cell_points_for(numeric, text, text, boolean, text, boolean, boolean)',
    'public.copy_season_cells(bigint, bigint)',
    'public.apply_balance(text, numeric, numeric, numeric, bigint, double precision)',
    'public.join_faction(text, text, numeric, integer, numeric)',
    'public.game_action(text, text, smallint, smallint, bigint, smallint, smallint, bigint, integer, numeric, integer)',
    'public.score_tick(timestamptz, numeric, numeric, integer, integer, integer, bigint, numeric, numeric)',
    'public.admin_create_season(text, timestamptz, integer, boolean, boolean, text[])',
    'public.horn_needed(integer, integer, numeric)',
    'public.fortress_namers(bigint)',
    'public.propose_fortress_name(text, smallint, smallint, text)',
    'public.admin_decide_fortress_name(bigint, smallint, smallint, boolean)',
    'public.admin_schedule_event(public.event_type, integer, integer, timestamptz, integer, integer, integer, integer, integer, integer, integer, integer, integer)',
    'public.horn_doubles(bigint, text, timestamptz)',
    'public.blow_war_horn(text, smallint, smallint, integer, integer, numeric)',
    'public.answer_war_horns(text, text, bigint, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;
