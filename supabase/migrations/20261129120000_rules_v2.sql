-- Rules v2 (SPEC, Nov 29 2026). Everything that changes how the war is reckoned:
--
-- * Rule 2 — a new diminishing formula that never gives more than the real force:
--     F <= threshold → F ;  F > threshold → 2 × √(threshold × F) − threshold   (100 000 → 53 245)
-- * Rule 2 — diminishing force on the BANNER's total per cell, not per player. A player's force is
--   now linear (soldiers × veteran multiplier); cell_strength applies effective_force() to the sum
--   of each Banner on each cell. Ten wallets of 10 000 and one wallet of 100 000 weigh the same.
--   The 20 000 per player per cell cap stays (raw force).
-- * Rule 2 — seniority is reset to zero when a season begins (begin_season()).
-- * Rule 3 — the 35 % Banner cap only applies once the total force of sworn players reaches a
--   minimum (join_faction p_cap_min_total, FACTION_CAP_MIN_FORCE = 500 000).
-- * Rule 4 — Forage: anyone may take an empty cell; when a Serf (1 to 9 soldiers) takes one, the
--   cell remembers its forager (cells.forager_wallet) until it changes hands, for a Renown bonus.
-- * Rule 7 — the hourly score is weighted by holding time. cell_holds logs every change of owner;
--   each earlier stretch of the hour scores for the Banner that held it; the last stretch (up to the
--   full hour) goes to the owner recomputed from the players' LOWEST force of the hour (unchanged
--   anti-snipe rule). The last Banner in the season's points scores ×1.5 (outsider). A forager
--   still on its cell, the cell held by its Banner, earns personal Forage Renown.
-- * The Monk's Chronicle: every tick writes the hour's real facts in monk_chronicle (one row per
--   hour); the line itself is written in TypeScript (src/lib/game/monk.ts), never invented.
-- * Rule 8 — Season 0 (the demo season) never opens Season I by itself: Season I is planned at
--   launch from config/game.ts (SEASON_ONE_STARTS_AT).
-- * Rule 10 — excluded wallets never reach the Chronicles' top 10 or badges.
--
-- Mirrored in TypeScript by src/lib/game/score.ts (tests/season.test.ts) and src/lib/game/rules.ts.

-- ---------------------------------------------------------------------------
-- 1. Rule 2: the new effective_force(), and the Banner's total on a cell goes through it
-- ---------------------------------------------------------------------------
drop function public.effective_force(bigint, bigint, double precision);

-- continuous at the threshold, never above F; float8 operations mirrored by effectiveForce() in TS
create function public.effective_force(p_raw bigint, p_threshold bigint default 10000)
returns bigint
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_raw <= p_threshold then greatest(p_raw, 0)
    else floor(2 * sqrt(p_threshold::double precision * p_raw::double precision) - p_threshold::double precision)::bigint
  end
$$;

comment on function public.effective_force(bigint, bigint) is
  'Rule 2: diminishing force on a Banner''s total per cell, never above it. Mirrored by effectiveForce() in src/lib/game/rules.ts.';

create or replace view public.cell_strength
with (security_invoker = true) as
select d.cell_id, d.season_id, p.faction_id, public.effective_force(sum(d.force)::bigint) as force
from public.deployments d
join public.players p on p.wallet = d.wallet
where p.faction_id is not null
group by d.cell_id, d.season_id, p.faction_id;

-- apply_balance: same signature, the stored force is now the RAW force (linear)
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
begin
  if p_balance < 0 or p_units_per_soldier <= 0 then
    raise exception 'invalid_balance';
  end if;

  select * into v from public.players p where p.wallet = p_wallet for update;
  if not found then
    return;
  end if;

  v_age := v.age_days + extract(epoch from (v_now - v.age_updated_at)) / 86400.0;
  if p_balance > v.balance then
    v_age := v_age * v.balance / p_balance; -- fresh tokens dilute seniority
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

-- ---------------------------------------------------------------------------
-- 2. Rule 7: who held each cell, and since when (server only)
-- ---------------------------------------------------------------------------
create table public.cell_holds (
  id bigint generated always as identity primary key,
  cell_id bigint not null references public.cells (id) on delete cascade,
  season_id bigint not null references public.seasons (id) on delete cascade,
  owner_faction_id text references public.factions (id),
  -- the owner before this change (the Chronicle's "taken from")
  prev_faction_id text references public.factions (id),
  since timestamptz not null default now()
);
create index cell_holds_cell_time_idx on public.cell_holds (cell_id, since desc, id desc);
create index cell_holds_season_time_idx on public.cell_holds (season_id, since);
alter table public.cell_holds enable row level security; -- no policy: server only

-- Rule 4 (Forage): the Serf who took this empty cell, until it changes hands
alter table public.cells add column forager_wallet text references public.players (wallet) on delete set null;

-- Forage Renown, shown under the Champion (also counted in renown)
alter table public.player_scores add column forage_renown numeric(14, 2) not null default 0 check (forage_renown >= 0);

-- Banner points are no longer whole: a cell held 10 minutes scores 10/60
alter table public.score_ticks alter column points type numeric(12, 2);

-- every currently held cell of the running season starts its log now
insert into public.cell_holds (cell_id, season_id, owner_faction_id, since)
select c.id, c.season_id, c.owner_faction_id, now()
from public.cells c join public.seasons s on s.id = c.season_id and s.status = 'active'
where c.owner_faction_id is not null;

create or replace function public.recompute_cell(p_cell_id bigint)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_cell public.cells;
  v_f1 bigint;
  v_f2 bigint;
  v_tied text[];
  v_owner text;
begin
  select * into v_cell from public.cells where id = p_cell_id for update;
  if not found then
    return;
  end if;

  -- cell_strength is already each Banner's effective force (rule 2, on the Banner's total)
  select coalesce(max(cs.force), 0) into v_f1 from public.cell_strength cs where cs.cell_id = p_cell_id;

  if v_f1 = 0 then
    v_owner := null;
    v_f2 := 0;
  else
    select array_agg(cs.faction_id) into v_tied
    from public.cell_strength cs where cs.cell_id = p_cell_id and cs.force = v_f1;

    if array_length(v_tied, 1) = 1 then
      v_owner := v_tied[1];
      select coalesce(max(cs.force), 0) into v_f2
      from public.cell_strength cs where cs.cell_id = p_cell_id and cs.force < v_f1;
    else
      v_owner := case when v_cell.owner_faction_id = any (v_tied) then v_cell.owner_faction_id end;
      v_f2 := v_f1;
    end if;
  end if;

  v_owner := coalesce(v_cell.base_faction_id, v_owner);
  update public.cells
  set owner_faction_id = v_owner,
      contested = v_f2 > 0 and (v_f1 - v_f2)::numeric / v_f1 < 0.10,
      flips = flips + case when v_owner is distinct from v_cell.owner_faction_id then 1 else 0 end,
      captured_at = case when v_cell.owner_faction_id is not null and v_owner is distinct from v_cell.owner_faction_id
                         then now() else captured_at end,
      -- Forage: a cell that changes hands forgets its forager
      forager_wallet = case when v_owner is distinct from v_cell.owner_faction_id then null else forager_wallet end
  where id = p_cell_id;

  if v_owner is distinct from v_cell.owner_faction_id then
    insert into public.cell_holds (cell_id, season_id, owner_faction_id, prev_faction_id)
    values (p_cell_id, v_cell.season_id, v_owner, v_cell.owner_faction_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Rule 3: the 35 % cap waits for a minimum total force
-- ---------------------------------------------------------------------------
drop function public.join_faction(text, text, numeric, integer);

create function public.join_faction(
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

  if v_player.faction_id = p_faction then
    return query select p_faction, false, greatest(0, p_max_switches - v_player.faction_switches);
    return;
  end if;

  if v_player.faction_id is not null and v_player.faction_switches >= p_max_switches then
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
      faction_switches = p.faction_switches + case when v_player.faction_id is null then 0 else 1 end
  where p.wallet = p_wallet
  returning p.faction_switches into v_player.faction_switches;

  return query select p_faction, v_player.faction_id is not null and v_player.faction_id <> p_faction,
    greatest(0, p_max_switches - v_player.faction_switches);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Rule 4: game_action remembers the Serf who forages an empty cell
-- ---------------------------------------------------------------------------
drop function public.game_action(text, text, smallint, smallint, bigint, smallint, smallint, bigint, integer);

create function public.game_action(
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
-- 5. The Monk's Chronicle: the facts of every scored hour (public read)
-- ---------------------------------------------------------------------------
create table public.monk_chronicle (
  id bigint generated always as identity primary key,
  season_id bigint not null references public.seasons (id) on delete cascade,
  hour timestamptz not null,
  facts jsonb not null,
  -- set when the line was posted on X (postMonkLine, off by default)
  posted_at timestamptz,
  unique (season_id, hour)
);
create index monk_chronicle_hour_idx on public.monk_chronicle (hour desc);
alter table public.monk_chronicle enable row level security;
create policy "public read monk_chronicle" on public.monk_chronicle for select to anon, authenticated using (true);
revoke insert, update, delete on public.monk_chronicle from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Rule 7: score_tick, time-weighted, Banner-level diminishing, outsider, Forage, Chronicle
-- ---------------------------------------------------------------------------
drop function public.score_tick(timestamptz, numeric, numeric, integer, integer, integer, bigint, double precision);
drop function if exists public.score_tick(timestamptz, numeric, numeric, integer, integer, integer);

create function public.score_tick(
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
begin
  select s.id into v_season from public.seasons s
  where s.status = 'active' and v_hour >= s.starts_at and v_hour < s.ends_at;
  if v_season is null then
    return;
  end if;

  if exists (select 1 from public.score_ticks t where t.season_id = v_season and t.hour = v_hour) then
    return query select t.faction_id, t.points from public.score_ticks t
      where t.season_id = v_season and t.hour = v_hour order by t.faction_id;
    return;
  end if;

  drop table if exists wg_min, wg_eff, wg_cells, wg_share, wg_renown, wg_forage;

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

  -- 3. every cell: its points and its owner at the full hour, from the lowest forces, with the
  --    diminishing rule applied to each Banner's total on the cell
  create temp table wg_cells on commit drop as
  with strength as (
    select e.cell_id, e.faction_id,
      public.effective_force(floor(sum(e.force))::bigint, p_dim_threshold) as force
    from wg_eff e where e.force > 0 group by e.cell_id, e.faction_id
  ),
  top as (
    select s.cell_id, max(s.force) as f1 from strength s where s.force > 0 group by s.cell_id
  ),
  leaders as (
    select s.cell_id, array_agg(s.faction_id) as tied
    from strength s join top t on t.cell_id = s.cell_id and s.force = t.f1
    group by s.cell_id
  )
  select c.id as cell_id, c.forager_wallet,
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

  -- 5. Banner points; the last Banner of the season so far scores ×p_outsider_multiplier
  --    (all the Banners tied last; nobody when every Banner is level)
  select min(x.pts), max(x.pts) into v_low, v_high
  from (select f.id, coalesce(sum(t.points), 0) as pts
        from public.factions f
        left join public.score_ticks t on t.faction_id = f.id and t.season_id = v_season and t.hour < v_hour
        group by f.id) x;

  insert into public.score_ticks (season_id, faction_id, hour, points)
  select v_season, f.id, v_hour,
    round(coalesce(sum(wc.points * sh.frac), 0)
          * (case when v_low < v_high and coalesce(prev.pts, 0) = v_low then p_outsider_multiplier else 1 end), 2)
  from public.factions f
  left join wg_share sh on sh.owner = f.id
  left join wg_cells wc on wc.cell_id = sh.cell_id
  left join (select t.faction_id, sum(t.points) as pts from public.score_ticks t
             where t.season_id = v_season and t.hour < v_hour group by t.faction_id) prev on prev.faction_id = f.id
  group by f.id, prev.pts;

  -- 6. Renown: a cell's time-weighted points shared among its holder's members on it
  create temp table wg_renown on commit drop as
  select e.wallet, sum(wc.points * sh.frac * e.force / tot.force) as gain
  from wg_eff e
  join wg_share sh on sh.cell_id = e.cell_id and sh.owner = e.faction_id
  join wg_cells wc on wc.cell_id = e.cell_id
  join (select e2.cell_id, e2.faction_id, sum(e2.force) as force from wg_eff e2 group by e2.cell_id, e2.faction_id) tot
    on tot.cell_id = e.cell_id and tot.faction_id = e.faction_id and tot.force > 0
  where e.force > 0 and wc.points > 0
  group by e.wallet;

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
        select f.wallet, f.gain, f.gain from wg_forage f) x
  group by x.wallet
  having round(sum(x.renown), 2) > 0
  on conflict (season_id, wallet) do update
    set renown = ps.renown + excluded.renown, forage_renown = ps.forage_renown + excluded.forage_renown;

  -- 8. the Monk's facts for this hour (real data only)
  select m.facts into v_prev from public.monk_chronicle m
  where m.season_id = v_season order by m.hour desc limit 1;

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
        order by sum(t.points) desc, t.faction_id limit 1) x where x.pts > 0)
  )
  on conflict (season_id, hour) do nothing;

  return query select t.faction_id, t.points from public.score_ticks t
    where t.season_id = v_season and t.hour = v_hour order by t.faction_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Rule 2 + 8: a season begins — seniority back to zero, force recomputed
-- ---------------------------------------------------------------------------
create function public.begin_season(p_season_id bigint, p_units_per_soldier numeric default 1000000000)
returns void
language plpgsql
set search_path = ''
as $$
declare
  w text;
begin
  update public.players set age_days = 0, age_updated_at = now() where age_days <> 0 or age_updated_at < now();
  for w in select p.wallet from public.players p where p.balance > 0 order by p.wallet loop
    perform public.apply_balance(w, (select p.balance from public.players p where p.wallet = w), p_units_per_soldier, 30);
  end loop;
  -- the new map's camps are held from the first minute (cell_holds starts here)
  insert into public.cell_holds (cell_id, season_id, owner_faction_id, since)
  select c.id, c.season_id, c.owner_faction_id, now()
  from public.cells c where c.season_id = p_season_id and c.owner_faction_id is not null;
end;
$$;

create or replace function public.season_tick(p_now timestamptz default now())
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_ev bigint;
  v_s public.seasons;
  v_log text := '';
begin
  for v_ev in
    select e.id from public.events e
    join public.seasons s on s.id = e.season_id and s.status = 'active'
    where e.type = 'plague' and e.applied_at is null and e.starts_at <= p_now
    order by e.starts_at
  loop
    perform public.apply_plague(v_ev);
    v_log := v_log || format('plague %s; ', v_ev);
  end loop;

  select * into v_s from public.seasons s where s.status = 'active';
  if found and v_s.ends_at <= p_now then
    v_log := v_log || format('knell of season %s, winner %s; ', v_s.number,
                             coalesce(public.end_season(v_s.id), 'none'));
  end if;

  if not exists (select 1 from public.seasons s where s.status = 'active') then
    update public.seasons s set status = 'active'
    where s.id = (select s2.id from public.seasons s2
                  where s2.status = 'scheduled' and s2.starts_at <= p_now
                  order by s2.starts_at limit 1)
    returning * into v_s;
    if found then
      perform public.begin_season(v_s.id);
      v_log := v_log || format('season %s begins; ', v_s.number);
    end if;
  end if;
  return nullif(v_log, '');
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. end_season: Season 0 opens nothing; excluded wallets are never honoured
-- ---------------------------------------------------------------------------
create or replace function public.end_season(
  p_season_id bigint,
  p_early boolean default false,
  p_season_days integer default 14,
  p_top integer default 10
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_s public.seasons;
  v_winner text;
  v_next bigint;
  v_start timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('wergild_score_tick'));

  select * into v_s from public.seasons s where s.id = p_season_id and s.status = 'active' for update;
  if not found then
    raise exception 'season_not_active';
  end if;
  if now() < v_s.ends_at and not p_early then
    raise exception 'season_not_over';
  end if;

  perform public.score_tick(least(v_s.ends_at, date_trunc('hour', now())));

  select f.id into v_winner
  from public.factions f
  left join (select t.faction_id, sum(t.points) as pts from public.score_ticks t
             where t.season_id = v_s.id group by t.faction_id) sc on sc.faction_id = f.id
  left join (select c.owner_faction_id, count(*) as n from public.cells c
             where c.season_id = v_s.id group by c.owner_faction_id) cc on cc.owner_faction_id = f.id
  where coalesce(sc.pts, 0) > 0
  order by sc.pts desc, coalesce(cc.n, 0) desc, f.id
  limit 1;

  insert into public.season_archives (season_id, winner_faction_id, scores, cells, top)
  values (
    v_s.id,
    v_winner,
    (select jsonb_object_agg(f.id, coalesce((select sum(t.points) from public.score_ticks t
                                              where t.season_id = v_s.id and t.faction_id = f.id), 0))
     from public.factions f),
    coalesce((select jsonb_agg(jsonb_build_array(c.x, c.y, c.owner_faction_id) order by c.y, c.x)
              from public.cells c where c.season_id = v_s.id and c.owner_faction_id is not null), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('rank', r.rank, 'wallet', r.wallet, 'faction', r.faction_id,
                                                  'renown', r.renown) order by r.rank)
              from (select ps.wallet, p.faction_id, ps.renown,
                           row_number() over (order by ps.renown desc, ps.wallet) as rank
                    from public.player_scores ps join public.players p on p.wallet = ps.wallet
                    where ps.season_id = v_s.id and ps.renown > 0 and not p.is_excluded
                    order by ps.renown desc, ps.wallet limit p_top) r), '[]'::jsonb)
  );

  update public.season_archives set moments = public.archive_moments(v_s.id) where season_id = v_s.id;
  insert into public.season_players (season_id, wallet, faction_id, renown, rank)
  select v_s.id, ps.wallet, p.faction_id, ps.renown,
         rank() over (order by ps.renown desc)
  from public.player_scores ps join public.players p on p.wallet = ps.wallet
  where ps.season_id = v_s.id and ps.renown > 0 and not p.is_excluded;

  insert into public.badges (wallet, season_id, rank, faction_id, renown)
  select (e->>'wallet'), v_s.id, (e->>'rank')::smallint, (e->>'faction'), (e->>'renown')::numeric
  from public.season_archives a, jsonb_array_elements(a.top) e
  where a.season_id = v_s.id;

  update public.seasons set status = 'ended', winner_faction_id = v_winner where id = v_s.id;

  -- every soldier back to reserve; a new Banner change is allowed (seniority resets when the
  -- next season begins: begin_season)
  delete from public.deployments d where d.season_id = v_s.id;
  update public.players p set reserve = p.force, faction_switches = 0
  where p.reserve <> p.force or p.faction_switches <> 0;

  -- the next season, on a fresh map, named after the winner. Season 0 (the demo season) opens
  -- nothing: Season I is planned at launch (config/game.ts SEASON_ONE_STARTS_AT).
  if v_s.number > 0 and not exists (select 1 from public.seasons s where s.status = 'scheduled') then
    v_start := v_s.ends_at;
    insert into public.seasons (number, name, starts_at, ends_at, status)
    values (
      (select max(s.number) + 1 from public.seasons s),
      public.next_season_name(v_winner),
      v_start,
      v_start + make_interval(days => p_season_days),
      case when v_start <= now() then 'active'::public.season_status else 'scheduled'::public.season_status end
    )
    returning id into v_next;
    perform public.copy_season_cells(v_s.id, v_next);
    if v_start <= now() then
      perform public.begin_season(v_next);
    end if;
  end if;

  return v_winner;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. existing players: their stored force becomes the raw force
-- ---------------------------------------------------------------------------
do $$
declare w text;
begin
  for w in select p.wallet from public.players p where p.balance > 0 order by p.wallet loop
    perform public.apply_balance(w, (select p.balance from public.players p where p.wallet = w), 1000000000, 30);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Server only
-- ---------------------------------------------------------------------------
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.apply_balance(text, numeric, numeric, numeric, bigint, double precision)',
    'public.recompute_cell(bigint)',
    'public.join_faction(text, text, numeric, integer, numeric)',
    'public.game_action(text, text, smallint, smallint, bigint, smallint, smallint, bigint, integer, numeric, integer)',
    'public.score_tick(timestamptz, numeric, numeric, integer, integer, integer, bigint, numeric, numeric)',
    'public.effective_force(bigint, bigint)',
    'public.begin_season(bigint, numeric)',
    'public.season_tick(timestamptz)',
    'public.end_season(bigint, boolean, integer, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;
