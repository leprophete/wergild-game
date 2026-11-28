-- The live war strip above the map (src/components/map/WarStrip.tsx): "Last battle 3 min ago".
-- cells.captured_at = when the cell last changed hands away from a Banner (taken by another, or
-- lost by its holder). Set by recompute_cell(); null until it happens. Public read like the rest of
-- cells (RLS unchanged). Nothing is back-filled: before this migration, no time was recorded.

alter table public.cells add column captured_at timestamptz;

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
      -- the Chronicles' "most disputed cell": every change of hands is counted
      flips = flips + case when v_owner is distinct from v_cell.owner_faction_id then 1 else 0 end,
      -- the live war strip's "last battle": a Banner's cell taken from it (or lost by it)
      captured_at = case when v_cell.owner_faction_id is not null and v_owner is distinct from v_cell.owner_faction_id
                         then now() else captured_at end
  where id = p_cell_id;
end;
$$;
