#!/usr/bin/env bash
set -euo pipefail
: "${SUPABASE_DB_URL:?Use a disposable test database}"

scratch="$(mktemp -d)"
trap 'rm -f -- "$scratch/first.log" "$scratch/second.log"; rmdir -- "$scratch"' EXIT
run_psql() {
  psql "$SUPABASE_DB_URL" --no-psqlrc --set ON_ERROR_STOP=1 "$@"
}

PGAPPNAME=ccis-audit-lock-holder run_psql >"$scratch/first.log" 2>&1 <<'SQL' &
BEGIN;
SELECT internal.append_admin_audit(
  'a0110000-0000-4000-8000-000000000001', 'devcom_head', 'concern.replied',
  'a0110000-0000-4000-8000-000000000031', '{}'
);
SELECT pg_sleep(5);
ROLLBACK;
SQL
first_pid=$!

await_query() {
  for ((attempt = 0; attempt < 40; attempt++)); do
    if [[ "$(run_psql -Atqc "$1")" == "t" ]]; then return 0; fi
    sleep 0.1
  done
  return 1
}

await_query "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'ccis-audit-lock-holder' AND wait_event = 'PgSleep')"

PGAPPNAME=ccis-audit-lock-waiter run_psql >"$scratch/second.log" 2>&1 <<'SQL' &
BEGIN;
SELECT internal.append_admin_audit(
  'a0110000-0000-4000-8000-000000000002', 'officer', 'concern.marked_read',
  'a0110000-0000-4000-8000-000000000032', '{"message_count":1}'
);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM internal.admin_audit_head AS h
    JOIN internal.admin_audit_entries AS e USING (sequence)
    WHERE h.entry_hash = e.entry_hash AND e.entry_hash = internal.admin_audit_digest(e)
      AND e.target_id = 'a0110000-0000-4000-8000-000000000032'
      AND e.previous_hash = coalesce(
        (SELECT prev.entry_hash FROM internal.admin_audit_entries AS prev WHERE prev.sequence = e.sequence - 1),
        decode(repeat('00', 32), 'hex')
      )
  ) THEN RAISE EXCEPTION 'Audit append after concurrent rollback did not extend the committed chain'; END IF;
END;
$$;
ROLLBACK;
SQL
second_pid=$!

await_query "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'ccis-audit-lock-waiter' AND wait_event_type = 'Lock')"
wait "$first_pid" || { cat "$scratch/first.log"; exit 1; }
wait "$second_pid" || { cat "$scratch/second.log"; exit 1; }
echo 'Concurrent audit appends serialize and preserve the chain after rollback.'
