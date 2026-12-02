-- Rule 12 — terrain, Banner powers, sealed Banners. Runs in an isolated test season and ALWAYS
-- ends with an exception, so nothing is written. Read each line: got vs expect.
-- Part 1 plays the hour of tests/powers.test.ts: the numbers must be the same.
do $$
declare
  log text := '';
  h timestamptz := date_trunc('hour', now());   -- the tick; the scored hour is [h - 1 h, h)
  u numeric := 1000000000;                       -- base units per soldier
  k numeric := 1000000;                          -- 1 token in base units
  s bigint;
  g text := 'PowersTestGxxxxxxxxxxxxxxxxxxxxxxxxx';  -- Goblins
  ch text := 'PowersTestCHxxxxxxxxxxxxxxxxxxxxxxxx'; -- Changelings
  w text := 'PowersTestWxxxxxxxxxxxxxxxxxxxxxxxxx';  -- Wretches
  kn text := 'PowersTestKxxxxxxxxxxxxxxxxxxxxxxxxx'; -- Knaves
  un text := 'PowersTestUxxxxxxxxxxxxxxxxxxxxxxxxx'; -- Unburied
  w2 text := 'PowersTestW2xxxxxxxxxxxxxxxxxxxxxxxx';
  w3 text := 'PowersTestW3xxxxxxxxxxxxxxxxxxxxxxxx';
  c1 bigint; c2 bigint; c3 bigint; c4 bigint; c5 bigint; c6 bigint; c7 bigint; m1 bigint; m2 bigint;
  r record;
  got text;
begin
  -- an isolated season with terrain and powers, all five Banners open
  update public.seasons set status = 'ended' where status in ('active', 'scheduled');
  insert into public.seasons (number, name, starts_at, ends_at, status, powers, terrain)
  values (999, 'Powers test', h - interval '3 hours', h + interval '1 day', 'active', true, true) returning id into s;
  insert into public.cells (season_id, x, y, kind, terrain, owner_faction_id) values (s, 0, 0, 'normal', 'mine', 'goblins') returning id into c1;
  insert into public.cells (season_id, x, y, kind, terrain, owner_faction_id) values (s, 1, 0, 'normal', 'fortress', 'changelings') returning id into c2;
  insert into public.cells (season_id, x, y, kind, owner_faction_id) values (s, 2, 0, 'normal', 'knaves') returning id into c3;
  insert into public.cells (season_id, x, y, kind, terrain, owner_faction_id) values (s, 3, 0, 'normal', 'ruins', 'knaves') returning id into c4;
  insert into public.cells (season_id, x, y, kind, terrain, owner_faction_id) values (s, 4, 0, 'normal', 'ruins', 'knaves') returning id into c5;
  insert into public.cells (season_id, x, y, kind, terrain, owner_faction_id) values (s, 5, 0, 'normal', 'ruins', 'knaves') returning id into c6;
  insert into public.cells (season_id, x, y, kind, owner_faction_id) values (s, 6, 0, 'bonus', 'knaves') returning id into c7;
  -- who held what: everything since before the hour; cell 3 taken from the Goblins at :40
  insert into public.cell_holds (cell_id, season_id, owner_faction_id, since)
  select x.id, s, x.o, h - interval '2 hours' from (values (c1, 'goblins'), (c2, 'changelings'), (c3, 'goblins'),
    (c4, 'knaves'), (c5, 'knaves'), (c6, 'knaves'), (c7, 'knaves')) x(id, o);
  insert into public.cell_holds (cell_id, season_id, owner_faction_id, prev_faction_id, since)
  values (c3, s, 'knaves', 'goblins', h - interval '20 minutes');
  -- the season so far: the Changelings lead, the Unburied are last
  insert into public.score_ticks (season_id, faction_id, hour, points) values
    (s, 'changelings', h - interval '2 hours', 10), (s, 'goblins', h - interval '2 hours', 5),
    (s, 'knaves', h - interval '2 hours', 5), (s, 'wretches', h - interval '2 hours', 5),
    (s, 'unburied', h - interval '2 hours', 0);

  insert into public.players (wallet, faction_id, age_updated_at, balance) values
    (g, 'goblins', now(), 100 * u), (ch, 'changelings', now(), 100 * u), (w, 'wretches', now(), 125 * u), (kn, 'knaves', now(), 240 * u);
  -- the bounties posted by the last tick: the Goblins' King on cell 3, the Changelings' on cell 2
  insert into public.monk_chronicle (season_id, hour, facts) values (s, h - interval '2 hours', jsonb_build_object(
    'hour', h - interval '2 hours', 'bounties', jsonb_build_array(
      jsonb_build_object('faction', 'goblins', 'cell', c3), jsonb_build_object('faction', 'changelings', 'cell', c2),
      jsonb_build_object('faction', 'knaves', 'cell', c4))));
  insert into public.balance_history (wallet, balance, observed_at) values
    (g, 100 * u, h - interval '70 minutes'), (ch, 100 * u, h - interval '70 minutes'),
    (w, 125 * u, h - interval '70 minutes'), (kn, 240 * u, h - interval '70 minutes');
  insert into public.deployments (wallet, cell_id, season_id, force) values
    (g, c1, s, 100), (ch, c2, s, 100), (w, c2, s, 125),
    (kn, c3, s, 200), (kn, c4, s, 10), (kn, c5, s, 10), (kn, c6, s, 10), (kn, c7, s, 10);

  -- a Weekend Blitz over cells 1–3 (x 0–2), ending with this hour
  insert into public.events (season_id, type, zone_x, zone_y, zone_w, zone_h, announced_at, starts_at, ends_at)
  values (s, 'blitz', 0, 0, 3, 1, h - interval '2 days', h - interval '48 hours', h);

  -- 1. the rules, one by one
  log := log || format(E'\n1 leader %s (expect changelings); tied → %s (expect null)',
    public.season_leader(s, h - interval '1 hour'),
    coalesce(public.season_leader(s, h - interval '3 hours'), 'null'));
  log := log || format(E'\n2 strength: fortress 100 → %s, Wretches 125 → %s, 100 000 fortress → %s (expect 150, 156, 79867)',
    public.banner_strength(100, 'changelings', 'changelings', 'fortress', 'changelings', true, true, true),
    public.banner_strength(125, 'wretches', 'changelings', 'fortress', 'changelings', true, true, true),
    public.banner_strength(100000, 'changelings', 'changelings', 'fortress', null, false, false, true));
  log := log || format(E'\n3 points: mine knaves %s, mine goblins %s, terrain-only goblins %s, tower of the ruins %s (expect 2, 3, 2, 6)',
    public.cell_points_for(1, 'knaves', 'mine', false, null, true, true),
    public.cell_points_for(1, 'goblins', 'mine', false, null, true, true),
    public.cell_points_for(1, 'goblins', 'mine', false, null, false, true),
    public.cell_points_for(3, 'knaves', null, true, 'knaves', false, true));

  -- the live map reads the same strengths (cell_strength): the fortress and the uprising
  log := log || format(E'\n3b live cell 2: changelings %s, wretches %s (expect 150, 156)',
    (select force from public.cell_strength where cell_id = c2 and faction_id = 'changelings'),
    (select force from public.cell_strength where cell_id = c2 and faction_id = 'wretches'));

  -- 2. the hour (tests/powers.test.ts: goblins 3, changelings 0, knaves 10, unburied 0, wretches 1)
  select string_agg(format('%s %s', t.faction_id, t.points), ', ' order by t.faction_id) into got from public.score_tick(h) t;
  log := log || format(E'\n4 points: %s\n  (expect changelings 0, goblins 3, knaves 10, unburied 0, wretches 1)', got);
  log := log || format(E'\n5 Renown G=%s W=%s K=%s CH=%s (expect 3, 51, 60, none: bounties on cells 2 and 3)',
    (select renown from public.player_scores where season_id = s and wallet = g),
    (select renown from public.player_scores where season_id = s and wallet = w),
    (select renown from public.player_scores where season_id = s and wallet = kn),
    coalesce((select renown::text from public.player_scores where season_id = s and wallet = ch), 'none'));

  select m.facts into r from public.monk_chronicle m where m.season_id = s and m.hour = h - interval '1 hour';
  log := log || format(E'\n6 claims %s\n  posted %s\n  (expect wretches from changelings, knaves from goblins; posted changelings %s, goblins %s, knaves %s, wretches %s)',
    (select string_agg(format('%s from %s', x ->> 'faction', x ->> 'from'), ', ') from jsonb_array_elements(r.facts -> 'bounty_claims') x),
    (select string_agg(format('%s %s', x ->> 'faction', x ->> 'cell'), ', ') from jsonb_array_elements(r.facts -> 'bounties') x),
    c2, c1, c3, c2);

  log := log || format(E'\n6b Blitz Renown %s; podium %s\n  (expect G 3, K 1, W 1 — cells 1–3 only, no bounty; podium G 1, K 2, W 3)',
    (select string_agg(format('%s %s', left(replace(b.wallet, 'PowersTest', ''), 1), b.renown::float8), ', ' order by b.wallet) from public.blitz_scores b
     join public.events ev on ev.id = b.event_id where ev.season_id = s),
    (select string_agg(format('%s %s', x ->> 'wallet', x ->> 'rank'), ', ') from jsonb_array_elements(r.facts -> 'blitz_podium') x));

  log := log || format(E'\n6c fortress Renown: %s (expect CH 0 → none: the Wretches took it; W holds cell 2 → W 1)',
    (select string_agg(format('%s %s', left(replace(f.wallet, 'PowersTest', ''), 1), f.renown::float8), ', ') from public.fortress_renown f where f.season_id = s));

  -- 3. after the hour the Knaves lead (15): the Wretches lose their uprising on the live map
  perform public.recompute_cell(c2);
  log := log || format(E'\n7 after the tick: leader %s; live fortress changelings %s, wretches %s, owner %s (expect knaves, 150, 125, changelings)',
    public.season_leader(s),
    (select force from public.cell_strength where cell_id = c2 and faction_id = 'changelings'),
    (select force from public.cell_strength where cell_id = c2 and faction_id = 'wretches'),
    (select owner_faction_id from public.cells where id = c2));

  -- 4. a marsh keeps soldiers twice as long
  insert into public.cells (season_id, x, y, kind, owner_faction_id) values (s, 10, 10, 'normal', 'wretches') returning id into m1;
  insert into public.cells (season_id, x, y, kind, terrain) values (s, 11, 10, 'normal', 'marsh') returning id into m2;
  update public.players set balance = 1000 * u, force = 1000, reserve = 1000 where wallet = w;
  select * into r from public.game_action(w, 'deploy', 11::smallint, 10::smallint, 50);
  log := log || format(E'\n8 marsh: wet for %s min (expect 120)', round(extract(epoch from (r.locked_until - now())) / 60));

  -- 5. the Unburied's seniority
  insert into public.players (wallet, faction_id) values (un, 'unburied');
  perform public.apply_balance(un, 100000 * k, u);
  update public.players set age_updated_at = now() - interval '15 days' where wallet = un;
  select * into r from public.apply_balance(un, 200000 * k, u);
  log := log || format(E'\n9 Unburied buy +100k after 15 days: age %s (expect 11.25; 7.5 for the others)', r.age_days);

  -- 6. the war horn: the Wretches' King (W, the largest holder) sounds it over m1; 1 active member → 2 must answer
  begin
    perform public.blow_war_horn(g, 10::smallint, 10::smallint);
    got := 'blown';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n13 the Goblins'' King sounds it over the Wretches'' field: %s (expect blown: any field but a Capital)', got);
  insert into public.players (wallet, faction_id, balance, force, reserve) values
    (w2, 'wretches', 10 * u, 10, 10), (w3, 'wretches', 10 * u, 10, 10);
  begin
    perform public.blow_war_horn(w2, 10::smallint, 10::smallint);
    got := 'blown';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n14 a mere member sounds it: %s (expect not_king)', got);
  select * into r from public.blow_war_horn(w, 10::smallint, 10::smallint);
  log := log || format(E'\n15 the King sounds it: needed %s (expect 2)', r.needed);
  perform public.game_action(w, 'deploy', 10::smallint, 10::smallint, 5);   -- the King himself does not count
  perform public.game_action(w2, 'deploy', 10::smallint, 10::smallint, 5);
  log := log || format(E'\n16 one answered: rallied %s, answered %s (expect 1, f)',
    (select h.rallied from public.war_horns h where h.season_id = s and h.faction_id = 'wretches'),
    (select h.answered_at is not null from public.war_horns h where h.season_id = s and h.faction_id = 'wretches'));
  perform public.game_action(w2, 'deploy', 10::smallint, 10::smallint, 1);  -- twice is still one
  perform public.game_action(w3, 'deploy', 10::smallint, 10::smallint, 5);
  select * into r from public.war_horns h where h.season_id = s and h.faction_id = 'wretches';
  log := log || format(E'\n17 two answered: rallied %s, doubles from +%s h for %s h (expect 2, 1, 6)', r.rallied,
    extract(epoch from (r.doubles_from - date_trunc('hour', now()))) / 3600, extract(epoch from (r.doubles_until - r.doubles_from)) / 3600);
  log := log || format(E'\n18 doubles m1 for the Wretches %s, the Goblins %s, before it starts %s (expect t, f, f)',
    public.horn_doubles(m1, 'wretches', r.doubles_from), public.horn_doubles(m1, 'goblins', r.doubles_from),
    public.horn_doubles(m1, 'wretches', r.doubles_from - interval '1 hour'));
  begin
    perform public.blow_war_horn(w, 11::smallint, 10::smallint);
    got := 'blown';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n19 again within 6 h: %s (expect horn_cooldown)', got);

  -- the Blitz begins on a Friday at 17:00 UTC, and only then
  begin
    perform public.admin_schedule_event('blitz', 10, 10,
      case when extract(isodow from (h + interval '7 hours') at time zone 'UTC') = 5
                and extract(hour from (h + interval '7 hours') at time zone 'UTC') = 17
           then h + interval '8 hours' else h + interval '7 hours' end);
    got := 'scheduled';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n20 a Blitz on another day: %s (expect not_friday_17_utc)', got);

  -- fortress names: the season over, W (most Renown on cell 2's fortress) names it; the admin approves
  update public.seasons set status = 'ended' where id = s;
  begin
    perform public.propose_fortress_name(g, 1::smallint, 0::smallint, 'Goblin Keep');
    got := 'named';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n21 another player names it: %s (expect not_your_fortress)', got);
  begin
    perform public.propose_fortress_name(w, 1::smallint, 0::smallint, 'http://x.io');
    got := 'named';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n22 a link for a name: %s (expect invalid_fortress_name)', got);
  perform public.propose_fortress_name(w, 1::smallint, 0::smallint, '  The   Red  Bastion ');
  perform public.admin_decide_fortress_name(s, 1::smallint, 0::smallint, true);
  log := log || format(E'\n23 named: %s (expect The Red Bastion approved)',
    (select f.name || ' ' || f.status from public.fortress_names f where f.season_id = s));
  begin
    perform public.propose_fortress_name(w, 1::smallint, 0::smallint, 'Another');
    got := 'renamed';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n24 renamed once approved: %s (expect already_named)', got);
  update public.seasons set status = 'active' where id = s;

  -- 7. sealed Banners
  update public.seasons set open_factions = array['wretches', 'goblins', 'knaves'] where id = s;
  begin
    perform public.join_faction(un, 'changelings');
    got := 'joined';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n10 join a sealed Banner: %s (expect banner_sealed)', got);
  begin
    perform public.game_action(ch, 'deploy', 11::smallint, 10::smallint, 1);
    got := 'played';
  exception when others then got := sqlerrm;
  end;
  log := log || format(E'\n11 a sealed Banner acts: %s (expect banner_sealed)', got);
  update public.players set faction_switches = 1 where wallet = ch;
  perform public.join_faction(ch, 'goblins');
  log := log || format(E'\n12 leaving a sealed Banner: now %s, switches %s (expect goblins, 1: free)',
    (select faction_id from public.players where wallet = ch), (select faction_switches from public.players where wallet = ch));

  raise exception 'ROLLBACK — results:%', log;
end $$;
