-- Additive and deliberately fails on namespace/role collisions.
create schema deschart_market;
create role deschart_market_writer nologin;
revoke all on schema deschart_market from public;
grant usage on schema deschart_market to deschart_market_writer;

create table deschart_market.snapshot (
    snapshot_id text primary key check (snapshot_id ~ '^[0-9a-f]{64}$'),
    source text not null check (length(source) between 1 and 100),
    ticker text not null check (ticker ~ '^[A-Z0-9]{2,6}$'),
    as_of timestamptz not null,
    first_session date not null,
    last_session date not null,
    candle_count integer not null check (candle_count between 1 and 512),
    quality_flags text[] not null,
    checked_at timestamptz not null,
    check (first_session <= last_session and last_session <= (as_of at time zone 'Asia/Jakarta')::date)
);
create index snapshot_ticker_as_of_idx on deschart_market.snapshot(ticker, as_of desc);
alter table deschart_market.snapshot enable row level security;
revoke all on deschart_market.snapshot from public;
grant select, insert on deschart_market.snapshot to deschart_market_writer;
create policy backend_read on deschart_market.snapshot for select to deschart_market_writer using (true);
create policy backend_append on deschart_market.snapshot for insert to deschart_market_writer with check (true);
