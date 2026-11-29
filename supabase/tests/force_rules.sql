-- Rule 2 — diminishing force: public.effective_force(). Run in the SQL editor (or via the Supabase MCP)
-- after the 20261129120000_rules_v2 migration (2 × √(10 000 × F) − 10 000 above 10 000). Read-only: nothing is written.
-- The expected figures and the two checksums are the same as in tests/force.test.ts, so both
-- versions (Postgres and TypeScript) are proven to give the same numbers.
with cases(f, expected) as (
  values (1000::bigint, 1000::bigint), (10000, 10000), (100000, 53245), (1000000, 190000), (0, 0), (10001, 10000)
),
sample as (
  select f::bigint from generate_series(0, 2000000, 7) f
  union all
  select f::bigint from generate_series(9990, 10100) f
),
sums as (
  select count(*) as n, sum(public.effective_force(f)) as s, sum(public.effective_force(f) * (f % 997)) as w from sample
)
select 'case ' || c.f as check, public.effective_force(c.f)::text as got, c.expected::text as expected,
       public.effective_force(c.f) = c.expected as ok
from cases c
union all
select 'sample size', n::text, '285826', n = 285826 from sums
union all
select 'checksum (sum)', s::text, '51021070577', s = 51021070577 from sums
union all
select 'checksum (weighted)', w::text, '25410830844886', w = 25410830844886 from sums
union all
-- never above the real force, 0 to 1 000 000
select 'never above F', count(*)::text, '0', count(*) = 0
from generate_series(0, 1000000) f where public.effective_force(f::bigint) > f;
