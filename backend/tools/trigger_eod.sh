#!/bin/sh
# Invoked by the external scheduler. Secrets come from its environment.
set -eu
: "${DESCHART_B3_EOD_URL:?Set the DESCHART B3 HTTPS origin}"
: "${DESCHART_B3_EOD_TOKEN:?Set the Auto EOD token}"
case "${DESCHART_B3_EOD_URL}" in
    https://*) ;;
    http://127.0.0.1:*) ;; # localhost verification
    *) echo 'Auto EOD requires an HTTPS origin' >&2; exit 2 ;;
esac
origin="${DESCHART_B3_EOD_URL%/}"
trigger="$origin/api/b3/eod/trigger"
if [ "${1:-}" ]; then
    # Encode the optional requested session as a query parameter.
    trigger="$trigger?session=$1"
fi

submit() {
    curl --silent --show-error --fail --max-time 65 --retry 1 --retry-max-time 85 \
        --request POST --header "Authorization: Bearer $DESCHART_B3_EOD_TOKEN" "$trigger"
}

job="$(submit)"
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    kind="$(printf '%s' "$job" | jq -er '.kind')"
    if [ "$kind" = manual ]; then
        sleep 5
        job="$(submit)"
        continue
    fi
    job_id="$(printf '%s' "$job" | jq -er '.id | select(test("^[0-9a-f-]{36}$"))')"
    job="$(curl --silent --show-error --fail --max-time 8 \
        --header "Authorization: Bearer $DESCHART_B3_EOD_TOKEN" "$origin/api/b3/eod/jobs/$job_id")"
    status="$(printf '%s' "$job" | jq -er '.status')"
    case "$status" in
        queued|running) sleep 5 ;;
        *)
            printf '%s\n' "$job" | jq '{id, session, status, counts}'
            [ "$status" = complete ]
            exit ;;
    esac
done
echo 'Auto EOD belum selesai ketika batas pemeriksaan tercapai.' >&2
exit 1
