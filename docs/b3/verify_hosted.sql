begin;
grant deschart_backend to postgres with inherit false, set true;
set local role deschart_backend;
do $$begin
    if has_schema_privilege(current_user, 'deschart_market', 'USAGE')
       or not pg_has_role(current_user, 'deschart_market_writer', 'SET') then
        raise exception 'Unexpected login privileges';
    end if;
end$$;

set local role deschart_market_writer;
insert into deschart_market.b3_snapshot values (repeat('f',64), '[]');
insert into deschart_market.b3_analysis values (repeat('e',64), repeat('f',64), 'probe', 'UATT', '{}');
insert into deschart_market.b3_job (id, scope, kind, session, status, universe, symbols, settings, rules)
values ('83d53144-5e31-4f47-8baf-cc96b6dc05bb', 'probe', 'manual', current_date, 'queued',
        '{}', array['UATT'], '{}', 'probe');
update deschart_market.b3_job set status='running' where scope='probe';
insert into deschart_market.b3_outcome (job_id,ticker,status,attempt,analysis_id)
values ('83d53144-5e31-4f47-8baf-cc96b6dc05bb', 'UATT', 'success', 1, repeat('e',64));

do $$begin
    if not exists(select 1 from deschart_market.b3_job where scope='probe' and status='running') then
        raise exception 'Writer did not record expected transition';
    end if;
    begin
        update deschart_market.b3_analysis set payload='{"changed":true}' where scope='probe';
        raise exception 'Writer unexpectedly rewrote historical analysis';
    exception when insufficient_privilege then null;
    end;
    begin
        delete from deschart_market.b3_outcome where ticker='UATT';
        raise exception 'Writer unexpectedly deleted outcomes';
    exception when insufficient_privilege then null;
    end;
end$$;
reset role;

-- Exercise RLS itself after temporarily granting client table access. The rollback
-- removes the probe data and these temporary grants.
grant usage on schema deschart_market to anon, authenticated;
grant select, insert, update on deschart_market.b3_job to anon, authenticated;
do $$declare client text; affected integer;
begin
    foreach client in array array['anon','authenticated'] loop
        execute format('set local role %I', client);
        if exists(select 1 from deschart_market.b3_job where scope='probe') then
            raise exception 'RLS exposed a job to %', client;
        end if;
        update deschart_market.b3_job set status='failed' where scope='probe';
        get diagnostics affected = row_count;
        if affected <> 0 then raise exception 'RLS allowed job update by %', client; end if;
        begin
            insert into deschart_market.b3_job (id,scope,kind,session,status,universe,symbols,settings,rules)
            values (gen_random_uuid(),'client','manual',current_date,'complete','{}',array['UATT'],'{}','probe');
            raise exception 'RLS allowed client insert by %', client;
        exception when insufficient_privilege then
            if sqlerrm not like '%row-level security%' then raise; end if;
        end;
        reset role;
    end loop;
end$$;
rollback;
