#!/bin/sh
# Disposable, loopback-only E2E stack. Uses the existing backend virtualenv and npm install.
set -eu
cd "$(dirname "$0")/../../.."
root="$(pwd)"
work="$(mktemp -d)"
prefix="deschart-b6-uat-$$"
postgres="$prefix-pg"
gotrue="$prefix-auth"
postgrest="$prefix-rest"
mailpit="$prefix-mail"
server_pid=
cleanup() {
    if [ -n "$server_pid" ]; then kill "$server_pid" >/dev/null 2>&1 || true; fi
    docker rm -fv "$gotrue" "$postgrest" "$mailpit" "$postgres" >/dev/null 2>&1 || true
    docker network rm "$prefix" >/dev/null 2>&1 || true
    rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

wait_http() {
    for i in $(seq 1 15); do
        if curl -fsS "$1" >/dev/null 2>&1; then return; fi
        sleep 1
    done
    echo "Local service did not respond at $1" >&2
    exit 1
}
sql() { docker exec -i "$postgres" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1"; }
wait_postgres() {
    for i in $(seq 1 20); do
        if docker exec "$postgres" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then return; fi
        sleep 1
    done
    echo "Local PostgreSQL failed to start" >&2
    exit 1
}

export UAT_JWT_SECRET="$(openssl rand -hex 32)"
export UAT_OWNER_EMAIL="owner-$(openssl rand -hex 12)@example.com"
export UAT_OWNER_PASSWORD="$(openssl rand -hex 24)"
export UAT_PYTHON="$root/backend/.venv/bin/python"
: "${UAT_PLAYWRIGHT:?Set UAT_PLAYWRIGHT to the absolute path of playwright/index.mjs}"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost \
    -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
    -keyout "$work/server.key" -out "$work/server.crt" 2>/dev/null

docker network create "$prefix" >/dev/null
docker run -d --name "$postgres" --network "$prefix" -e POSTGRES_HOST_AUTH_METHOD=trust \
    -p 127.0.0.1:55436:5432 postgres:17.12 >/dev/null
wait_postgres
docker cp "$work/server.crt" "$postgres:/var/lib/postgresql/server.crt" >/dev/null
docker cp "$work/server.key" "$postgres:/var/lib/postgresql/server.key" >/dev/null
docker exec -u 0 "$postgres" sh -c 'chown postgres:postgres /var/lib/postgresql/server.crt /var/lib/postgresql/server.key &&
    chmod 600 /var/lib/postgresql/server.key'
sql postgres <<'SQL'
alter system set ssl_cert_file = '/var/lib/postgresql/server.crt';
alter system set ssl_key_file = '/var/lib/postgresql/server.key';
alter system set ssl = 'on';
create database deschart_e2e;
create role anon;
create role authenticated;
create role service_role;
create role deschart_uat_rest login noinherit;
grant anon, authenticated, service_role to deschart_uat_rest;
SQL
docker restart "$postgres" >/dev/null
wait_postgres
sql deschart_e2e <<'SQL'
create schema auth;
alter role postgres in database deschart_e2e set search_path to auth, public;
SQL
docker run -d --name "$mailpit" --network "$prefix" -p 127.0.0.1:55439:8025 axllent/mailpit:v1.27.8 >/dev/null
docker run -d --name "$gotrue" --network "$prefix" -p 127.0.0.1:55437:9999 \
    -e GOTRUE_DB_DRIVER=postgres -e "GOTRUE_DB_DATABASE_URL=postgres://postgres@$postgres:5432/deschart_e2e?sslmode=disable" \
    -e GOTRUE_DB_NAMESPACE=auth -e "GOTRUE_JWT_SECRET=$UAT_JWT_SECRET" -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_ADMIN_ROLES=service_role \
    -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_AUD=authenticated \
    -e GOTRUE_API_HOST=0.0.0.0 -e PORT=9999 -e API_EXTERNAL_URL=http://127.0.0.1:55437 \
    -e GOTRUE_SITE_URL=http://127.0.0.1:55440 -e 'GOTRUE_URI_ALLOW_LIST=http://127.0.0.1:55440/**' \
    -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=false \
    -e "GOTRUE_SMTP_HOST=$mailpit" -e GOTRUE_SMTP_PORT=1025 -e GOTRUE_SMTP_ADMIN_EMAIL=uat@example.com \
    -e GOTRUE_SMTP_MAX_FREQUENCY=1s supabase/gotrue:v2.177.0 >/dev/null
wait_http http://127.0.0.1:55437/health
sql deschart_e2e <<'SQL'
grant usage on schema auth to authenticated, anon;
SQL
for migration in supabase/migrations/*.sql; do sql deschart_e2e < "$migration"; done
for check in docs/b4/verify_*.sql; do sql deschart_e2e < "$check" >/dev/null; done
printf 'PASS B4 SQL membership, research and RSI invariants\n'
docker run -d --name "$postgrest" --network "$prefix" -p 127.0.0.1:55438:3000 \
    -e "PGRST_DB_URI=postgres://deschart_uat_rest@$postgres:5432/deschart_e2e?sslmode=disable" \
    -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
    -e "PGRST_JWT_SECRET=$UAT_JWT_SECRET" postgrest/postgrest:v13.0.4 >/dev/null
wait_http http://127.0.0.1:55438/

export DESCHART_B6_TEST_ADMIN_DSN="host=localhost port=55436 user=postgres dbname=deschart_e2e sslmode=verify-full sslrootcert=$work/server.crt"
export DESCHART_B3_DATABASE_URL="host=localhost port=55436 user=deschart_backend dbname=deschart_e2e sslmode=verify-full sslrootcert=$work/server.crt"
export DESCHART_B6_OWNER_ID="$(node --input-type=module <<'JS'
import { createHmac } from 'node:crypto';
const prefix = ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({
  role: 'service_role', exp: Math.floor(Date.now() / 1000) + 60,
})].map(value => Buffer.from(value).toString('base64url')).join('.');
const key = prefix + '.' + createHmac('sha256', process.env.UAT_JWT_SECRET).update(prefix).digest('base64url');
const response = await fetch('http://127.0.0.1:55437/admin/users', {
  method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
  body: JSON.stringify({email: process.env.UAT_OWNER_EMAIL, password: process.env.UAT_OWNER_PASSWORD, email_confirm: true}),
});
if (!response.ok) throw new Error(`Local owner fixture setup failed with HTTP ${response.status}`);
console.log((await response.json()).id);
JS
)"
(cd backend && DESCHART_B6_PROVISION_DSN="$DESCHART_B6_TEST_ADMIN_DSN" "$UAT_PYTHON" -m tools.provision_owner \
    --user-id "$DESCHART_B6_OWNER_ID" --email "$UAT_OWNER_EMAIL")
export VITE_DESCHART_SUPABASE_URL=https://deschart-uat.supabase.co DESCHART_SUPABASE_URL=https://deschart-uat.supabase.co
export VITE_DESCHART_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_uat DESCHART_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_uat
export VITE_DESCHART_B3=1 VITE_DESCHART_B4=1 DESCHART_B4_ENABLED=1 DESCHART_B3_UAT=1 DESCHART_B3_PROVIDER=fixture
export DESCHART_PROVIDER=disabled DESCHART_B3_SCAN_LIMIT=5 DESCHART_B3_EOD_ENABLED=0 DESCHART_B5_EOD_READY=0
npm run lint
npm run build

export DESCHART_B7_PAYMENT_MODE=SANDBOX DESCHART_B7_MIDTRANS_SERVER_KEY="SB-Mid-server-uat-$(openssl rand -hex 16)"
started_at="$(node -p 'Date.now()')"
(cd backend && exec "$UAT_PYTHON" -m uvicorn fixture_server:fixture_app --app-dir tests/uat --factory \
    --host 127.0.0.1 --port 55440) > "$work/uvicorn.log" 2>&1 &
server_pid=$!
wait_http http://127.0.0.1:55440/healthz
ready_at="$(node -p 'Date.now()')"
printf 'Startup to first successful health probe: %s ms\n' "$((ready_at - started_at))"
if [ "${DESCHART_UAT_SQL_ONLY:-0}" != 1 ] && ! node backend/tests/uat/browser.mjs; then
    tail -30 "$work/uvicorn.log" | sed -E 's/([?&]code=)[^ &"]+/\1[redacted]/g'
    exit 1
fi
if [ "${DESCHART_UAT_BASELINE_ONLY:-0}" != 1 ]; then
    (cd backend && DESCHART_B3_TEST_DSN="$DESCHART_B3_DATABASE_URL" env \
        -u DESCHART_IDX_DATABASE -u DESCHART_B4_ENABLED -u DESCHART_B3_UAT -u DESCHART_B3_PROVIDER -u DESCHART_B3_SCAN_LIMIT \
        -u DESCHART_B7_PAYMENT_MODE -u DESCHART_B7_MIDTRANS_SERVER_KEY \
        "$UAT_PYTHON" -m pytest -q --tb=short)
fi
docker exec "$postgres" pg_dump -U postgres -d deschart_e2e --format=custom > "$work/deschart.dump"
docker exec "$postgres" createdb -U postgres deschart_restore
docker exec -i "$postgres" pg_restore -U postgres --exit-on-error -d deschart_restore < "$work/deschart.dump"
sql deschart_restore <<'SQL'
do $$
begin
    if to_regclass('public.b7_chart_images') is null or not exists (select 1 from deschart_operations.eod_control)
        or not exists (select 1 from public.b4_memberships where is_admin) then
        raise exception 'DESCHART backup restore check failed';
    end if;
end;
$$;
SQL
printf 'PASS local PostgreSQL backup and restore\n'
ps -p "$server_pid" -o rss,%cpu,etime
awk '/DESCHART scan manual / { print }' "$work/uvicorn.log"
sql deschart_e2e <<'SQL'
select pg_database_size(current_database()) as local_database_bytes,
       (select count(*) from pg_stat_activity where backend_type='client backend'
           and datname=current_database()) as local_client_connections,
       (select sum(pg_column_size(candles)) from deschart_market.b3_snapshot) as candle_payload_bytes,
       (select sum(pg_column_size(payload)) from deschart_market.b3_analysis) as analysis_payload_bytes,
       (select coalesce(sum(octet_length(png_base64)),0) from public.b7_chart_images) as chart_base64_bytes;
SQL
