-- B4 only. B3 tables, grants and policies are untouched.
create schema deschart_accounts;
revoke all on schema deschart_accounts from public;
grant usage on schema deschart_accounts to authenticated;

create table public.b4_memberships (
    user_id uuid primary key references auth.users(id) on delete cascade,
    account_status text not null default 'ACTIVE' check (account_status in ('ACTIVE', 'SUSPENDED', 'DISABLED')),
    is_admin boolean not null default false,
    trial_started_at timestamptz,
    trial_ends_at timestamptz,
    vip_started_at timestamptz,
    vip_ends_at timestamptz,
    updated_at timestamptz not null default now(),
    check ((trial_started_at is null) = (trial_ends_at is null)),
    check (trial_ends_at = trial_started_at + interval '72 hours'),
    check ((vip_started_at is null) = (vip_ends_at is null)),
    check (vip_ends_at > vip_started_at)
);

alter table public.b4_memberships enable row level security;
revoke all on public.b4_memberships from public, anon, authenticated, service_role;
grant select on public.b4_memberships to authenticated;
create policy b4_memberships_read_own on public.b4_memberships for select to authenticated
    using (user_id = (select auth.uid()));

-- The authenticated caller cannot write any entitlement or choose its expiry.
create function deschart_accounts.claim_trial() returns void
language plpgsql security definer set search_path = '' as $$
declare
    caller uuid := auth.uid();
    started timestamptz := statement_timestamp();
begin
    if not exists (
        select 1 from auth.users
        where id = caller and email_confirmed_at is not null and not is_anonymous
    ) then
        raise insufficient_privilege using message = 'Verified email required';
    end if;

    insert into public.b4_memberships as membership (user_id, trial_started_at, trial_ends_at)
    values (caller, started, started + interval '72 hours')
    on conflict (user_id) do update
    set trial_started_at = excluded.trial_started_at,
        trial_ends_at = excluded.trial_ends_at,
        updated_at = started
    where membership.trial_started_at is null
      and membership.vip_started_at is null
      and membership.account_status = 'ACTIVE';
end;
$$;
revoke all on function deschart_accounts.claim_trial() from public, anon, authenticated, service_role;
grant execute on function deschart_accounts.claim_trial() to authenticated;

create function public.b4_claim_trial() returns void
language sql security invoker set search_path = '' as $$
    select deschart_accounts.claim_trial();
$$;
revoke all on function public.b4_claim_trial() from public, anon, authenticated, service_role;
grant execute on function public.b4_claim_trial() to authenticated;
