-- Run on a disposable database with Supabase-compatible roles and auth.users.
begin;
insert into auth.users (id, email, email_confirmed_at)
values ('dc444444-0000-4000-8000-000000000001', 'b4-a@example.invalid', now()),
       ('dc444444-0000-4000-8000-000000000002', 'b4-b@example.invalid', now());

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dc444444-0000-4000-8000-000000000001', true);
insert into public.b4_research (user_id, kind, ticker, payload)
values (auth.uid(), 'note', 'BBCA', '"Catatan pribadi"'),
       (auth.uid(), 'watchlist', 'BBCA', '{}'),
       (auth.uid(), 'drawing', 'BBCA', '[]');
insert into public.b4_research (user_id, kind, ticker, payload)
values (auth.uid(), 'note', 'BBCA', '"Cadangan lokal"') on conflict do nothing;
select public.b4_patch_preferences(auth.uid(), '{"compactMode":true}');
select public.b4_patch_preferences(auth.uid(), '{"showRsiByDefault":false}');

do $$
begin
    if (select payload from public.b4_research where kind='note') <> '"Catatan pribadi"' then
        raise exception 'duplicate import overwrote a note';
    end if;
    if (select payload from public.b4_research where kind='preferences') <>
        '{"compactMode":true,"showRsiByDefault":false}' then
        raise exception 'preferences patch lost another setting';
    end if;
    begin
        insert into public.b4_research (user_id, kind, ticker, payload)
        values (auth.uid(), 'note', 'BBRI', to_jsonb(repeat('x', 10001)));
        raise exception 'oversized note accepted';
    exception when check_violation then null;
    end;
end;
$$;

select set_config('request.jwt.claim.sub', 'dc444444-0000-4000-8000-000000000002', true);
do $$
begin
    if exists (select 1 from public.b4_research) then
        raise exception 'caller can read another account research';
    end if;
    update public.b4_research set payload='"Changed"' where ticker='BBCA' and kind='note';
    if found then raise exception 'caller can update another account research'; end if;
    delete from public.b4_research where ticker='BBCA';
    if found then raise exception 'caller can delete another account research'; end if;
    begin
        insert into public.b4_research (user_id, kind, ticker, payload)
        values ('dc444444-0000-4000-8000-000000000001', 'note', 'BBRI', '"foreign"');
        raise exception 'could insert data for another account';
    exception when insufficient_privilege then null;
    end;
end;
$$;

reset role;
set local role anon;
do $$
begin
    if has_table_privilege(current_user, 'public.b4_research', 'select') or
       has_function_privilege(current_user, 'public.b4_patch_preferences(uuid,jsonb)', 'execute') then
        raise exception 'anon can access research';
    end if;
end;
$$;
rollback;
