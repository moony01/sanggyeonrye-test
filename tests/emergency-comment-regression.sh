#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."

candidate=$(node tests/emergency-comment-candidate.js --hash)
printf 'SGT QA candidate start %s\n' "$candidate"

db=
api=
stop_api() {
  if [[ -n $api ]]; then docker rm -f "$api" >/dev/null; api=; fi
}
cleanup() {
  stop_api
  if [[ -n $db ]]; then docker rm -f "$db" >/dev/null; fi
}
trap cleanup EXIT

db=$(docker run -d --pull never --network none --read-only --cap-drop ALL --label sgt.qa.disposable=yes \
  --tmpfs /tmp:rw,nosuid,nodev,mode=1777 --user postgres --entrypoint bash \
  public.ecr.aws/supabase/postgres:17.6.1.166 -ec '
    export LC_ALL=C
    mkdir -m 700 /tmp/sgt-test
    initdb -D /tmp/sgt-test/db --auth=trust --username=postgres --no-sync >/dev/null
    exec postgres -D /tmp/sgt-test/db -c listen_addresses=127.0.0.1 -k /tmp/sgt-test
  ')
psql_local() {
  docker exec -i "$db" psql -X -q -h /tmp/sgt-test -U postgres -d postgres -v ON_ERROR_STOP=1 "$@" -f -
}
start_api() {
  api=$(docker run -d --pull never --read-only --cap-drop ALL --network "container:$db" \
    -e PGRST_DB_URI=postgresql://authenticator@127.0.0.1/postgres \
    -e PGRST_DB_ANON_ROLE=anon -e PGRST_DB_SCHEMAS=public -e PGRST_SERVER_HOST=127.0.0.1 \
    public.ecr.aws/supabase/postgrest:v14.5)
  for ((attempt=0; attempt<40; attempt++)); do
    if docker exec "$db" curl -fs -o /dev/null http://127.0.0.1:3000/; then return; fi
    sleep 0.25
  done
  printf '%s\n' 'Synthetic PostgREST did not become ready' >&2
  return 1
}
for ((attempt=0; attempt<40; attempt++)); do
  if docker exec "$db" pg_isready -q -h /tmp/sgt-test; then break; fi
  sleep 0.25
done

if [[ ${1:-} == --members ]]; then
  {
    printf '%s\n' 'CREATE ROLE anon NOLOGIN;' 'CREATE ROLE authenticated NOLOGIN;' \
      'CREATE ROLE authenticator LOGIN NOINHERIT;' 'GRANT anon, authenticated TO authenticator;'
    cat tests/sgt-auth.fixture.sql db_schema/sgt_tables.sql tests/sgt-before48.sql db_schema/sgt_comment_permissions.sql
  } | psql_local
  node tests/sgt-member-db.js "$db" transition
  start_api
  node tests/sgt-member-db.js "$db" public
  SGT_SYNTHETIC_CONTAINER="$db" node --test tests/comment-client.test.js
  [[ $(node tests/emergency-comment-candidate.js --hash) == "$candidate" ]]
  printf 'SGT member candidate passed %s\n' "$candidate"
  exit 0
fi

{
  printf '%s\n' \
    'CREATE ROLE anon NOLOGIN;' 'CREATE ROLE authenticated NOLOGIN;' \
    'CREATE ROLE authenticator LOGIN NOINHERIT;' 'GRANT anon, authenticated TO authenticator;'
  cat db_schema/sgt_tables.sql
  # Production catalog names and emergency-era app privileges, with synthetic rows only.
  printf '%s\n' \
    'ALTER POLICY "Allow read for all" ON public.sgt_comments RENAME TO "Allow read";' \
    'ALTER POLICY "Allow insert for all" ON public.sgt_comments RENAME TO "Allow insert";' \
    'ALTER POLICY "Allow update for all" ON public.sgt_comments RENAME TO "Allow update";' \
    'ALTER POLICY "Allow delete for all" ON public.sgt_comments RENAME TO "Allow delete";' \
    'ALTER FUNCTION public.update_sgt_comment(integer, text, text) SET search_path = public;' \
    'ALTER FUNCTION public.delete_sgt_comment(integer, text) SET search_path = public;' \
    'GRANT SELECT (id, created_at, nickname, content, face_type, parent_id) ON public.sgt_comments TO anon, authenticated;' \
    'GRANT INSERT ON public.sgt_comments TO anon, authenticated;' \
    'GRANT USAGE ON SEQUENCE public.sgt_comments_id_seq TO anon, authenticated;'
} | psql_local

catalog_and_rows() {
  printf '%s\n' \
    "SELECT md5(string_agg(c::text, ',' ORDER BY c.id)) FROM public.sgt_comments c;" \
    "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.sgt_comments'::regclass AND conname = 'sgt_comments_parent_id_fkey';" \
    "SELECT md5(string_agg(p::text, ',' ORDER BY policyname)) FROM pg_policies p WHERE schemaname = 'public' AND tablename = 'sgt_comments';" \
    "SELECT md5(string_agg(pg_get_functiondef(oid) || coalesce(proacl::text, ''), ',' ORDER BY proname)) FROM pg_proc WHERE oid IN ('public.update_sgt_comment(integer,text,text)'::regprocedure, 'public.delete_sgt_comment(integer,text)'::regprocedure);" \
    "SELECT count(*) FROM pg_attribute WHERE attrelid = 'public.sgt_comments'::regclass AND attname = 'deleted_at' AND NOT attisdropped;" \
    | psql_local -At
}

start_api
node tests/emergency-comment-postgrest.js "$db" baseline
stop_api
before=$(catalog_and_rows)
if rollback_output=$(sed '/^COMMIT;$/i SELECT 1 / 0;' db_schema/sgt_comment_permissions.sql | psql_local 2>&1); then
  printf '%s\n' 'Expected migration rollback was not exercised' >&2
  exit 1
fi
if [[ $rollback_output != *"division by zero"* || $(catalog_and_rows) != "$before" ]]; then
  printf '%s\n' 'Migration rollback guard failed' >&2
  exit 1
fi
printf '%s\n' 'PASS migration transaction failure rolls back rows, FK, policies, RPC definitions and deleted_at'
cat db_schema/sgt_comment_permissions.sql | psql_local
psql_local <<'SQL'
DO $$
DECLARE
  app_role text;
  target regclass := 'public.sgt_comments'::regclass;
BEGIN
  FOREACH app_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF pg_catalog.has_column_privilege(app_role, target, 'password', 'SELECT')
       OR pg_catalog.has_any_column_privilege(app_role, target, 'UPDATE')
       OR pg_catalog.has_table_privilege(app_role, target, 'DELETE')
       OR NOT pg_catalog.has_table_privilege(app_role, target, 'INSERT')
       OR NOT pg_catalog.has_column_privilege(app_role, target, 'deleted_at', 'SELECT')
       OR NOT pg_catalog.has_function_privilege(app_role, 'public.update_sgt_comment(integer,text,text)', 'EXECUTE')
       OR NOT pg_catalog.has_function_privilege(app_role, 'public.delete_sgt_comment(integer,text)', 'EXECUTE') THEN
      RAISE EXCEPTION 'SGT candidate did not preserve the emergency app privileges';
    END IF;
  END LOOP;
END;
$$;
SQL
printf '%s\n' 'PASS post-migration metadata: both app roles keep private credentials, read/insert and RPC access'
start_api
node tests/emergency-comment-postgrest.js "$db" candidate
node --test tests/comment-client.test.js

if [[ $(node tests/emergency-comment-candidate.js --hash) != "$candidate" ]]; then
  printf '%s\n' 'Candidate files changed while tests ran' >&2
  exit 1
fi
printf 'SGT QA candidate passed %s\n' "$candidate"

if [[ $# -gt 0 && $1 == --preview ]]; then
  SGT_QA_TESTED_CANDIDATE="$candidate" node tests/emergency-comment-postgrest.js "$db" preview
fi
