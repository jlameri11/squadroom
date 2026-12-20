-- 0458 — the board's two small helpers keep a fixed search path (0293's rule;
-- test-rls 247). `app_private.ticker_kinds()` (0453) and
-- `app_private.whole_minutes(bigint)` (0456) were written as bare SQL
-- functions; every function of ours names its search path.
alter function app_private.ticker_kinds() set search_path = public;
alter function app_private.whole_minutes(bigint) set search_path = public;
