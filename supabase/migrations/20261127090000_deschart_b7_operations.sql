-- Additive B7 operations. Browser roles cannot access private records.
create role deschart_operations nologin;
grant deschart_operations to deschart_backend with inherit false, set true;

create schema deschart_operations;
revoke all on schema deschart_operations from public, anon, authenticated, service_role;
grant usage on schema deschart_operations to deschart_operations;

-- Expose only the directory fields needed by the authorized HQ user search.
create view deschart_operations.directory with (security_barrier = true) as
select id, email, created_at, email_confirmed_at
from auth.users where not is_anonymous;
revoke all on deschart_operations.directory from public, anon, authenticated, service_role;
grant select on deschart_operations.directory to deschart_operations;

grant select, insert (user_id), update (account_status, vip_started_at, vip_ends_at, updated_at)
    on public.b4_memberships to deschart_operations;
create policy b7_memberships_operations_read on public.b4_memberships for select to deschart_operations
    using (true);
create policy b7_memberships_operations_insert on public.b4_memberships for insert to deschart_operations
    with check (not is_admin);
create policy b7_memberships_operations_update on public.b4_memberships for update to deschart_operations
    using (not is_admin) with check (not is_admin);

create table deschart_operations.plans (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(name) between 1 and 80),
    duration integer not null check (duration in (1, 3, 6, 12)),
    price integer not null check (price between 1000 and 100000000),
    enabled boolean not null default false,
    updated_at timestamptz not null default now()
);

create table deschart_operations.vouchers (
    code text primary key check (code ~ '^[A-Z0-9_-]{4,32}$'),
    kind text not null check (kind in ('discount', 'free')),
    percent integer check (percent between 1 and 99),
    amount integer check (amount between 1 and 100000000),
    duration integer check (duration in (1, 3, 6, 12)),
    plan_id uuid references deschart_operations.plans,
    user_id uuid references auth.users,
    max_uses integer not null check (max_uses between 1 and 10000),
    expires_at timestamptz not null,
    enabled boolean not null default false,
    updated_at timestamptz not null default now(),
    check ((kind = 'discount' and num_nonnulls(percent, amount) = 1 and duration is null)
        or (kind = 'free' and percent is null and amount is null and duration is not null and plan_id is null))
);

create table deschart_operations.orders (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users,
    request_id uuid not null,
    mode text not null check (mode = 'SANDBOX'),
    plan_id uuid not null references deschart_operations.plans,
    plan_name text not null,
    duration integer not null check (duration in (1, 3, 6, 12)),
    base_price integer not null,
    discount integer not null,
    gross integer not null check (gross >= 1000 and gross = base_price - discount and discount >= 0),
    voucher_code text references deschart_operations.vouchers,
    currency text not null check (currency = 'IDR') default 'IDR',
    status text not null check (status in ('pending','paid','failed','expired','cancelled','refunded','review')) default 'pending',
    provider_status text,
    provider_transaction text unique,
    redirect_url text,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    checked_at timestamptz,
    paid_at timestamptz,
    credited_from timestamptz,
    credited_until timestamptz,
    last_error text,
    unique (user_id, request_id)
);
create index b7_orders_recent on deschart_operations.orders (created_at desc, id);
create index b7_orders_account on deschart_operations.orders (user_id, created_at desc);
create index b7_orders_voucher on deschart_operations.orders (voucher_code, status, user_id) where voucher_code is not null;

create table deschart_operations.redemptions (
    code text references deschart_operations.vouchers,
    user_id uuid references auth.users,
    redeemed_at timestamptz not null default now(),
    primary key (code, user_id)
);

create table deschart_operations.revocations (
    user_id uuid primary key references auth.users,
    revoked_at timestamptz not null
);

create table deschart_operations.audit (
    id bigint generated always as identity primary key,
    actor uuid,
    action text not null,
    target text not null,
    reason text,
    before_value jsonb,
    after_value jsonb,
    created_at timestamptz not null default now()
);

create table deschart_operations.csv_bundles (
    user_id uuid primary key references auth.users,
    revision text not null check (revision ~ '^[0-9a-f]{64}$'),
    bundle bytea not null check (octet_length(bundle) between 1 and 2000000),
    imported_at timestamptz not null default now()
);

create table deschart_operations.eod_control (
    singleton boolean primary key default true check (singleton),
    paused boolean not null default true,
    updated_at timestamptz not null default now()
);
insert into deschart_operations.eod_control default values;

alter table deschart_operations.plans enable row level security;
alter table deschart_operations.vouchers enable row level security;
alter table deschart_operations.orders enable row level security;
alter table deschart_operations.redemptions enable row level security;
alter table deschart_operations.revocations enable row level security;
alter table deschart_operations.audit enable row level security;
alter table deschart_operations.csv_bundles enable row level security;
alter table deschart_operations.eod_control enable row level security;

create policy b7_plans_operations on deschart_operations.plans to deschart_operations using (true) with check (true);
create policy b7_vouchers_operations on deschart_operations.vouchers to deschart_operations using (true) with check (true);
create policy b7_orders_operations on deschart_operations.orders to deschart_operations using (true) with check (true);
create policy b7_redemptions_operations on deschart_operations.redemptions to deschart_operations using (true) with check (true);
create policy b7_revocations_operations on deschart_operations.revocations to deschart_operations using (true) with check (true);
create policy b7_csv_operations on deschart_operations.csv_bundles to deschart_operations using (true) with check (true);
create policy b7_control_operations on deschart_operations.eod_control to deschart_operations using (true) with check (true);
create policy b7_audit_read on deschart_operations.audit for select to deschart_operations using (true);
create policy b7_audit_append on deschart_operations.audit for insert to deschart_operations with check (true);

revoke all on all tables in schema deschart_operations from public, anon, authenticated, service_role;
grant select on deschart_operations.directory to deschart_operations;
grant select, insert, update on deschart_operations.plans, deschart_operations.vouchers,
    deschart_operations.orders, deschart_operations.revocations, deschart_operations.csv_bundles to deschart_operations;
grant select, update (paused, updated_at) on deschart_operations.eod_control to deschart_operations;
grant select, insert on deschart_operations.redemptions, deschart_operations.audit to deschart_operations;

-- Surface existing, immutable RSI revisions in the unified audit view.
grant usage on schema deschart_accounts to deschart_operations;
grant select (version, period, changed_by, created_at) on deschart_accounts.rsi_versions to deschart_operations;
create policy b7_rsi_audit_read on deschart_accounts.rsi_versions for select to deschart_operations using (true);

-- A private PNG per ticker complements the editable B4 drawings.
create table public.b7_chart_images (
    user_id uuid not null references auth.users on delete cascade,
    ticker text not null check (ticker ~ '^[A-Z0-9]{2,6}$'),
    source_mode text not null check (source_mode in ('fixture','personal_csv','licensed')),
    png_base64 text not null check (octet_length(png_base64) between 24 and 600000
        and png_base64 ~ '^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$' and length(png_base64) % 4 = 0),
    updated_at timestamptz not null default now(),
    primary key (user_id,ticker)
);
alter table public.b7_chart_images enable row level security;
revoke all on public.b7_chart_images from public, anon, authenticated, service_role;
grant select, insert, delete on public.b7_chart_images to authenticated;
grant update (user_id,ticker,png_base64,source_mode,updated_at) on public.b7_chart_images to authenticated;
create policy b7_chart_image_ownership on public.b7_chart_images to authenticated
    using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

create function deschart_accounts.limit_chart_images() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
    new.updated_at := statement_timestamp();
    if tg_op = 'UPDATE' then
        if (new.user_id,new.ticker) is distinct from (old.user_id,old.ticker) then
            raise check_violation using message = 'Chart image identity cannot be changed';
        end if;
        return new;
    end if;
    if new.user_id is distinct from auth.uid() then
        raise insufficient_privilege using message = 'Chart image owner required';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 28447));
    if not exists (select 1 from public.b7_chart_images where user_id=new.user_id and ticker=new.ticker)
        and (select count(*) from public.b7_chart_images where user_id=new.user_id) >= 20 then
        raise check_violation using message = 'Chart image limit reached';
    end if;
    return new;
end;
$$;
revoke all on function deschart_accounts.limit_chart_images() from public, anon, authenticated, service_role;
create trigger b7_chart_image_limit before insert or update on public.b7_chart_images
    for each row execute function deschart_accounts.limit_chart_images();
