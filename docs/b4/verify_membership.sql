-- Run on a disposable database with Supabase-compatible roles and auth.users.
begin;
insert into auth.users (id, email, email_confirmed_at)
values ('dc444444-0000-4000-8000-000000000001', 'b4-a@example.invalid', now()),
       ('dc444444-0000-4000-8000-000000000002', 'b4-b@example.invalid', null);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dc444444-0000-4000-8000-000000000001', true);
select public.b4_claim_trial();
do $$
declare
    first_end timestamptz;
begin
    select trial_ends_at into strict first_end from public.b4_memberships;
    if first_end <> now() + interval '72 hours' and
       not exists (select 1 from public.b4_memberships
                   where trial_ends_at - trial_started_at = interval '72 hours') then
        raise exception 'incorrect trial duration';
    end if;
    perform public.b4_claim_trial();
    if (select trial_ends_at from public.b4_memberships) is distinct from first_end then
        raise exception 'repeat trial extended the original';
    end if;
    begin
        update public.b4_memberships set is_admin = true;
        raise exception 'caller granted itself admin';
    exception when insufficient_privilege then null;
    end;
end;
$$;

select set_config('request.jwt.claim.sub', 'dc444444-0000-4000-8000-000000000002', true);
do $$
begin
    if exists (select 1 from public.b4_memberships) then
        raise exception 'another user can read the entitlement';
    end if;
    begin
        perform public.b4_claim_trial();
        raise exception 'unconfirmed user claimed a trial';
    exception when insufficient_privilege then null;
    end;
end;
$$;

reset role;
set local role anon;
do $$
begin
    if has_table_privilege(current_user, 'public.b4_memberships', 'select') or
       has_function_privilege(current_user, 'public.b4_claim_trial()', 'execute') then
        raise exception 'anon has entitlement access';
    end if;
end;
$$;
rollback;
