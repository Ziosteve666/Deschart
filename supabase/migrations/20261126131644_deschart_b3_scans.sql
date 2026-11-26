create table deschart_market.b3_snapshot (
    snapshot_id text primary key check (snapshot_id ~ '^[0-9a-f]{64}$'),
    candles jsonb not null check (jsonb_typeof(candles) = 'array')
);

create table deschart_market.b3_analysis (
    id text primary key check (id ~ '^[0-9a-f]{64}$'),
    snapshot_id text not null references deschart_market.b3_snapshot(snapshot_id),
    scope text not null,
    ticker text not null check (ticker ~ '^[A-Z0-9]{2,6}$'),
    payload jsonb not null
);
create index b3_analysis_snapshot_idx on deschart_market.b3_analysis(snapshot_id);

create table deschart_market.b3_job (
    id uuid primary key,
    scope text not null,
    kind text not null check (kind in ('manual', 'eod')),
    session date not null,
    status text not null check (status in ('queued', 'running', 'complete', 'partial', 'incomplete', 'failed')),
    created_at timestamptz not null default now(),
    started_at timestamptz,
    finished_at timestamptz,
    published_at timestamptz,
    attempt integer not null default 1 check (attempt between 1 and 3),
    universe jsonb not null,
    symbols text[] not null check (cardinality(symbols) between 1 and 24),
    settings jsonb not null,
    rules text not null
);

create unique index b3_single_active_job on deschart_market.b3_job ((true))
    where status in ('queued', 'running');
create unique index b3_eod_session on deschart_market.b3_job(scope, session) where kind = 'eod';
create index b3_jobs_recent on deschart_market.b3_job(scope, created_at desc);
create index b3_jobs_published on deschart_market.b3_job(scope, session desc, published_at desc)
    where published_at is not null;

create table deschart_market.b3_outcome (
    job_id uuid not null references deschart_market.b3_job(id),
    ticker text not null check (ticker ~ '^[A-Z0-9]{2,6}$'),
    status text not null check (status in ('success', 'failed', 'skipped', 'unavailable')),
    reason text,
    attempt integer not null check (attempt between 1 and 3),
    analysis_id text references deschart_market.b3_analysis(id),
    primary key (job_id, ticker)
);
create index b3_outcome_analysis_idx on deschart_market.b3_outcome(analysis_id);

alter table deschart_market.b3_snapshot enable row level security;
alter table deschart_market.b3_analysis enable row level security;
alter table deschart_market.b3_job enable row level security;
alter table deschart_market.b3_outcome enable row level security;
revoke all on deschart_market.b3_snapshot, deschart_market.b3_analysis,
    deschart_market.b3_job, deschart_market.b3_outcome from public, anon, authenticated;
grant select, insert on deschart_market.b3_snapshot, deschart_market.b3_analysis
    to deschart_market_writer;
grant select, insert on deschart_market.b3_job, deschart_market.b3_outcome to deschart_market_writer;
grant update (status, started_at, finished_at, published_at, attempt)
    on deschart_market.b3_job to deschart_market_writer;
grant update (status, reason, analysis_id, attempt)
    on deschart_market.b3_outcome to deschart_market_writer;

create policy b3_snapshot_read on deschart_market.b3_snapshot for select to deschart_market_writer using (true);
create policy b3_snapshot_append on deschart_market.b3_snapshot for insert to deschart_market_writer with check (true);
create policy b3_analysis_read on deschart_market.b3_analysis for select to deschart_market_writer using (true);
create policy b3_analysis_append on deschart_market.b3_analysis for insert to deschart_market_writer with check (true);
create policy b3_job_read on deschart_market.b3_job for select to deschart_market_writer using (true);
create policy b3_job_insert on deschart_market.b3_job for insert to deschart_market_writer with check (true);
create policy b3_job_update on deschart_market.b3_job for update to deschart_market_writer using (true) with check (true);
create policy b3_outcome_read on deschart_market.b3_outcome for select to deschart_market_writer using (true);
create policy b3_outcome_insert on deschart_market.b3_outcome for insert to deschart_market_writer with check (true);
create policy b3_outcome_update on deschart_market.b3_outcome for update to deschart_market_writer using (true) with check (true);
