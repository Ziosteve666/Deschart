-- Backend login authenticates only after an operator provisions its credential.
-- PG17 explicit membership: privileges activate only inside SET LOCAL ROLE.
create role deschart_backend login noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
grant deschart_market_writer to deschart_backend with inherit false, set true;
