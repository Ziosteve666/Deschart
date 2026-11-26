-- Run on a disposable database with Supabase-compatible roles and auth.users.
begin;
insert into auth.users (id, email, email_confirmed_at)
values ('dc444444-0000-4000-8000-000000000001', 'b4-a@example.invalid', now()),
       ('dc444444-0000-4000-8000-000000000002', 'b4-b@example.invalid', now());
insert into public.b4_memberships (user_id, is_admin)
values ('dc444444-0000-4000-8000-000000000001', true);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dc444444-0000-4000-8000-000000000002', true);
do $$
begin
    begin
        perform public.b4_change_rsi(14, 1);
        raise exception 'non-admin changed RSI';
    exception when insufficient_privilege then null;
    end;
end;
$$;

select set_config('request.jwt.claim.sub', 'dc444444-0000-4000-8000-000000000001', true);
do $$
declare v bigint;
begin
    if (public.b4_rsi_history()->0->>'period')::integer <> 10 then
        raise exception 'default period is not 10';
    end if;
    begin
        perform public.b4_change_rsi(257, 1);
        raise exception 'invalid RSI period accepted';
    exception when check_violation then null;
    end;
    v := public.b4_change_rsi(14, 1);
    if v <= 1 or (public.b4_rsi_history()->0->>'period')::integer <> 14 or
       (public.b4_rsi_history()->1->>'period')::integer <> 10 or
       (public.b4_rsi_history()->0->>'changed_by')::uuid <> auth.uid() then
        raise exception 'missing historical RSI configuration or actor';
    end if;
    begin
        perform public.b4_change_rsi(16, 1);
        raise exception 'stale editor replaced a newer version';
    exception when sqlstate 'PT409' then null;
    end;
    if public.b4_change_rsi(14, v) <> v then
        raise exception 'same-value update created an unnecessary revision';
    end if;
end;
$$;

reset role;
update public.b4_memberships set account_status='SUSPENDED'
where user_id='dc444444-0000-4000-8000-000000000001';
set local role authenticated;
do $$
begin
    begin
        perform public.b4_rsi_history();
        raise exception 'suspended admin could access configuration';
    exception when insufficient_privilege then null;
    end;
end;
$$;

reset role;
set local role deschart_market_writer;
do $$
begin
    if (select period from deschart_accounts.rsi_versions order by version desc limit 1) <> 14 then
        raise exception 'market role cannot see current settings';
    end if;
    if has_table_privilege(current_user, 'deschart_accounts.rsi_versions', 'insert') or
       has_column_privilege(current_user, 'deschart_accounts.rsi_versions', 'changed_by', 'select') then
        raise exception 'market role has excess privileges';
    end if;
end;
$$;
rollback;
