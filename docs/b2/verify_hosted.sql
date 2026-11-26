begin;
grant deschart_backend to postgres with inherit false, set true;
set local role deschart_backend;
do $$begin
 if not pg_has_role(current_user,'deschart_market_writer','SET') or has_schema_privilege(current_user,'deschart_market','USAGE') then raise exception 'Unexpected login rights'; end if;
end$$;
set local role deschart_market_writer;
insert into deschart_market.snapshot values(repeat('b',64),'b2-rollback-test','UAT',now(),current_date-1,current_date-1,1,'{}',now());
do $$begin
 if (select count(*) from deschart_market.snapshot where snapshot_id=repeat('b',64)) <> 1 then raise exception 'writer read failed'; end if;
 begin
  update deschart_market.snapshot set source='probe' where snapshot_id=repeat('b',64);
  raise exception 'writer update unexpectedly allowed';
 exception when insufficient_privilege then null; end;
end$$;
reset role;
do $$declare client text;
begin
 foreach client in array array['anon','authenticated'] loop
  execute format('set local role %I',client);
  begin
   insert into deschart_market.snapshot values(repeat('c',64),'probe','UAT',now(),current_date-1,current_date-1,1,'{}',now());
   raise exception 'client insert unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
   update deschart_market.snapshot set source='probe' where snapshot_id=repeat('b',64);
   raise exception 'client update unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  reset role;
 end loop;
end$$;
rollback;
