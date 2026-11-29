-- Rules v2 follow-up: the Monk's Chronicle is public, read only. Its "public read" policy
-- (20261129120000_rules_v2) needs the table privilege too: default privileges are revoked on this
-- project. Only the server (service role) writes to it; RLS is on with no write policy.
grant select on public.monk_chronicle to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.monk_chronicle from anon, authenticated;
