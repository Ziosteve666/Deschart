create table deschart_accounts.rsi_versions (
    version bigint generated always as identity primary key,
    period integer not null check (period between 2 and 256),
    changed_by uuid,
    created_at timestamptz not null default statement_timestamp()
);
insert into deschart_accounts.rsi_versions (period) values (10);

alter table deschart_accounts.rsi_versions enable row level security;
revoke all on deschart_accounts.rsi_versions from public, anon, authenticated, service_role;
grant usage on schema deschart_accounts to deschart_market_writer;
grant select (version, period) on deschart_accounts.rsi_versions to deschart_market_writer;
create policy b4_rsi_read_runtime on deschart_accounts.rsi_versions for select to deschart_market_writer
    using (true);

create function deschart_accounts.require_rsi_admin() returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
    caller uuid := auth.uid();
begin
    if not exists (
        select 1 from public.b4_memberships
        where user_id = caller and account_status = 'ACTIVE' and is_admin
    ) then
        raise insufficient_privilege using message = 'Administrator required';
    end if;
    return caller;
end;
$$;
revoke all on function deschart_accounts.require_rsi_admin() from public, anon, authenticated, service_role;

create function deschart_accounts.rsi_history() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
    perform deschart_accounts.require_rsi_admin();
    return (
        select jsonb_agg(to_jsonb(revision) order by version desc)
        from (select version, period, changed_by, created_at from deschart_accounts.rsi_versions
              order by version desc limit 20) revision
    );
end;
$$;
revoke all on function deschart_accounts.rsi_history() from public, anon, authenticated, service_role;
grant execute on function deschart_accounts.rsi_history() to authenticated;

create function deschart_accounts.change_rsi(requested integer, expected bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
    actor uuid := deschart_accounts.require_rsi_admin();
    current_version bigint;
    current_period integer;
begin
    if requested is null or requested not between 2 and 256 then
        raise check_violation using message = 'RSI period must be between 2 and 256';
    end if;
    perform pg_advisory_xact_lock(23870441);
    select version, period into strict current_version, current_period
        from deschart_accounts.rsi_versions order by version desc limit 1;
    if expected is distinct from current_version then
        raise sqlstate 'PT409' using message = 'RSI revision has changed';
    end if;
    if requested <> current_period then
        insert into deschart_accounts.rsi_versions (period, changed_by)
        values (requested, actor) returning version into current_version;
    end if;
    return current_version;
end;
$$;
revoke all on function deschart_accounts.change_rsi(integer, bigint) from public, anon, authenticated, service_role;
grant execute on function deschart_accounts.change_rsi(integer, bigint) to authenticated;

create function public.b4_rsi_history() returns jsonb
language sql security invoker set search_path = '' as $$
    select deschart_accounts.rsi_history();
$$;
revoke all on function public.b4_rsi_history() from public, anon, authenticated, service_role;
grant execute on function public.b4_rsi_history() to authenticated;

create function public.b4_change_rsi(requested integer, expected bigint) returns bigint
language sql security invoker set search_path = '' as $$
    select deschart_accounts.change_rsi(requested, expected);
$$;
revoke all on function public.b4_change_rsi(integer, bigint) from public, anon, authenticated, service_role;
grant execute on function public.b4_change_rsi(integer, bigint) to authenticated;
