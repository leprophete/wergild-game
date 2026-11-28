-- Rule 2 (updated SPEC): diminishing force against the biggest holders.
-- With F = floor(soldiers × veteran multiplier), the force that counts is
--   F                                    if F <= threshold (10 000)
--   floor(threshold + coef × √(F − threshold))   otherwise (coef 100)
-- e.g. 100 000 → 40 000, 1 000 000 → 109 498.
-- effective_force() is the one definition. apply_balance() stores it in players.force, so the
-- reserve, deployments, the 20 000 per-cell cap, the 35 % Banner cap (banner_status, join_faction)
-- all read effective force; score_tick() applies it to each player's hourly minimum.
-- Mirrored in TypeScript by effectiveForce() (src/lib/game/rules.ts), same float8 operations.
-- Existing players above the threshold are re-synced at the end of this file.

create function public.effective_force(
  p_raw bigint,
  p_threshold bigint default 10000,
  p_coef double precision default 100
)
returns bigint
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_raw <= p_threshold then greatest(p_raw, 0)
    else floor(p_threshold::double precision + p_coef * sqrt((p_raw - p_threshold)::double precision))::bigint
  end
$$;

comment on function public.effective_force(bigint, bigint, double precision) is
  'Rule 2: diminishing force above the threshold. Mirrored by effectiveForce() in src/lib/game/rules.ts.';

-- ---------------------------------------------------------------------------
-- apply_balance — unchanged except the force is now the effective force
-- ---------------------------------------------------------------------------
drop function public.apply_balance(text, numeric, numeric, numeric);

create function public.apply_balance(
  p_wallet text,
  p_balance numeric,
  p_units_per_soldier numeric,
  p_veteran_days numeric default 30,
  p_dim_threshold bigint default 10000,
  p_dim_coef double precision default 100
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
    return; -- not a player: nothing to do
  end if;

  v_age := v.age_days + extract(epoch from (v_now - v.age_updated_at)) / 86400.0;
  if p_balance > v.balance then
    v_age := v_age * v.balance / p_balance; -- fresh tokens dilute seniority
  end if;

  v_soldiers := floor(p_balance / p_units_per_soldier);
  v_force := case
    when v.is_excluded then 0
    else public.effective_force(floor(v_soldiers * (1 + least(v_age, p_veteran_days) / p_veteran_days))::bigint,
                                p_dim_threshold, p_dim_coef)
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

revoke execute on function public.apply_balance(text, numeric, numeric, numeric, bigint, double precision) from public, anon, authenticated;
grant execute on function public.apply_balance(text, numeric, numeric, numeric, bigint, double precision) to service_role;

-- ---------------------------------------------------------------------------
-- score_tick — unchanged except each player's hourly minimum is an effective force
-- ---------------------------------------------------------------------------
drop function public.score_tick(timestamptz, numeric, numeric, integer, integer, integer);

create function public.score_tick(
  p_tick timestamptz,
  p_units_per_soldier numeric default 1000000000, -- 1 000 tokens × 10^6 (config/game.ts)
  p_veteran_days numeric default 30,
  p_cell_points integer default 1,
  p_bonus_points integer default 3,
  p_tithe_multiplier integer default 3,
  p_dim_threshold bigint default 10000,
  p_dim_coef double precision default 100
)
returns table (faction_id text, points bigint)
language plpgsql
set search_path = ''
as $$
declare
  v_hour timestamptz := date_trunc('hour', p_tick) - interval '1 hour';
  v_end timestamptz := date_trunc('hour', p_tick);
  v_season bigint;
begin
  select s.id into v_season from public.seasons s
  where s.status = 'active' and v_hour >= s.starts_at and v_hour < s.ends_at;
  if v_season is null then
    return;
  end if;

  -- already scored: return what was recorded, change nothing
  if exists (select 1 from public.score_ticks t where t.season_id = v_season and t.hour = v_hour) then
    return query select t.faction_id, t.points::bigint from public.score_ticks t
      where t.season_id = v_season and t.hour = v_hour order by t.faction_id;
    return;
  end if;

  drop table if exists wg_min, wg_eff, wg_cells;

  -- 1. lowest force of each player during the hour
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
    else public.effective_force(floor(
      floor(least(b.at_start, coalesce(b.min_inside, b.at_start)) / p_units_per_soldier)
      * (1 + least(greatest(0, b.age_days + extract(epoch from (v_end - b.age_updated_at)) / 86400.0), p_veteran_days) / p_veteran_days)
    )::bigint, p_dim_threshold, p_dim_coef) end::bigint as force_min,
    coalesce((select sum(d.force) from public.deployments d where d.wallet = b.wallet and d.season_id = v_season), 0)::bigint as deployed
  from bal b;

  -- 2. what each deployment is worth for this hour
  create temp table wg_eff on commit drop as
  select d.cell_id, m.wallet, m.faction_id,
    d.force * least(1, m.force_min::numeric / nullif(m.deployed, 0)) as force
  from public.deployments d
  join wg_min m on m.wallet = d.wallet
  where d.season_id = v_season and m.deployed > 0;

  -- 3. owner of every cell for this hour, and its points
  create temp table wg_cells on commit drop as
  with strength as (
    select e.cell_id, e.faction_id, sum(e.force) as force from wg_eff e where e.force > 0 group by e.cell_id, e.faction_id
  ),
  top as (
    select s.cell_id, max(s.force) as f1 from strength s group by s.cell_id
  ),
  leaders as (
    select s.cell_id, array_agg(s.faction_id) as tied
    from strength s join top t on t.cell_id = s.cell_id and s.force = t.f1
    group by s.cell_id
  )
  select c.id as cell_id,
    coalesce(
      c.base_faction_id,
      case
        when l.tied is null then null
        when array_length(l.tied, 1) = 1 then l.tied[1]
        when c.owner_faction_id = any (l.tied) then c.owner_faction_id
        else null
      end
    ) as owner,
    -- rule 4: a base camp always belongs to its Banner but is worth no point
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

  -- 4. Banner points (one row per Banner, zero included)
  insert into public.score_ticks (season_id, faction_id, hour, points)
  select v_season, f.id, v_hour, coalesce(sum(wc.points), 0)
  from public.factions f
  left join wg_cells wc on wc.owner = f.id
  group by f.id;

  -- 5. Renown: each held cell's points shared among the holder's members on it
  insert into public.player_scores as ps (season_id, wallet, renown)
  select v_season, e.wallet, round(sum(wc.points * e.force / tot.force), 2)
  from wg_eff e
  join wg_cells wc on wc.cell_id = e.cell_id and wc.owner = e.faction_id
  join (select e2.cell_id, e2.faction_id, sum(e2.force) as force from wg_eff e2 group by e2.cell_id, e2.faction_id) tot
    on tot.cell_id = e.cell_id and tot.faction_id = e.faction_id and tot.force > 0
  where e.force > 0 and wc.points > 0
  group by e.wallet
  on conflict (season_id, wallet) do update set renown = ps.renown + excluded.renown;

  return query select t.faction_id, t.points::bigint from public.score_ticks t
    where t.season_id = v_season and t.hour = v_hour order by t.faction_id;
end;
$$;

revoke execute on function public.score_tick(timestamptz, numeric, numeric, integer, integer, integer, bigint, double precision)
  from public, anon, authenticated;
grant execute on function public.score_tick(timestamptz, numeric, numeric, integer, integer, integer, bigint, double precision) to service_role;

-- ---------------------------------------------------------------------------
-- existing players above the threshold: re-run apply_balance on their stored balance, so their
-- force becomes the effective force and, if they now have more deployed than force, rule 6 trims
-- their deployments (reserve first, then the same share everywhere) and recomputes those cells.
-- 1 000 tokens × 10^6 decimals per soldier, 30 days for the full veteran bonus (config/game.ts).
-- ---------------------------------------------------------------------------
do $$
declare w text;
begin
  for w in select p.wallet from public.players p where p.force > 10000 order by p.wallet loop
    perform public.apply_balance(w, (select p.balance from public.players p where p.wallet = w), 1000000000, 30);
  end loop;
end $$;
