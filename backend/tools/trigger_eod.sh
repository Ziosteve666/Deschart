#!/bin/sh
# Invoked by the external scheduler. Secrets come from its environment.
set -eu
: "${DESCHART_B3_EOD_URL:?Set the DESCHART B3 HTTPS origin}"
: "${DESCHART_B3_EOD_TOKEN:?Set the Auto EOD token}"
case "${DESCHART_B3_EOD_URL}" in
    https://* | http://127.0.0.1:*) ;;
    *) echo 'Auto EOD requires an HTTPS origin' >&2; exit 2 ;;
esac
api="${DESCHART_B3_EOD_URL%/}/api/b3/eod"

read_api() {
    curl --silent --show-error --fail --max-time "${2:-15}" \
        --header "Authorization: Bearer $DESCHART_B3_EOD_TOKEN" "$api/$1"
}

run_session() {
    session="$1"
    case "$session" in
        [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
        *) echo 'Format sesi harus YYYY-MM-DD.' >&2; return 2 ;;
    esac
    job="$(curl --silent --show-error --fail --max-time 65 --retry 1 --retry-max-time 85 \
        --request POST --header "Authorization: Bearer $DESCHART_B3_EOD_TOKEN" "$api/trigger?session=$session")" || return
    kind="$(printf '%s' "$job" | jq -er '.kind')" || return
    if [ "$kind" != eod ]; then
        echo 'Manual Scan masih berjalan.' >&2
        return 1
    fi
    job_id="$(printf '%s' "$job" | jq -er '.id | select(test("^[0-9a-f-]{36}$"))')" || return
    for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
        status="$(printf '%s' "$job" | jq -er '.status')" || return
        case "$status" in
            queued|running)
                sleep 8
                job="$(read_api "jobs/$job_id")" || return
                ;;
            *)
                printf '%s\n' "$job" | jq '{id, session, status, attempt, retry_at, counts}'
                [ "$status" = complete ]
                return
                ;;
        esac
    done
    echo 'Auto EOD belum selesai ketika batas pemeriksaan tercapai.' >&2
    return 1
}

if [ "${1:-}" ]; then
    run_session "$1"
    exit
fi

plan="$(read_api plan 75)"
current="$(printf '%s' "$plan" | jq -r '.current // empty')"
catch_up="$(printf '%s' "$plan" | jq -r '.catch_up // empty')"
if [ -z "$current" ]; then
    echo 'Belum ada sesi BEI dalam cakupan kalender.'
    exit 0
fi
result=0
run_session "$current" || result=$?
if [ "$catch_up" ]; then
    run_session "$catch_up" || result=$?
fi
exit "$result"
