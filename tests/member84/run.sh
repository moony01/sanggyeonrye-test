#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
test "$(docker context show)" = default
test "$(docker context inspect default --format '{{.Endpoints.docker.Host}}')" = unix:///var/run/docker.sock
test -z "${DOCKER_HOST:-}${DOCKER_CONTEXT:-}"
db=
api=
cleanup(){
  if [[ -n "$api" ]]; then docker rm -f "$api" >/dev/null; fi
  if [[ -n "$db" ]]; then docker rm -f "$db" >/dev/null; fi
}
trap cleanup EXIT
db=$(docker run -d --pull never --network none --read-only --cap-drop ALL --label sgt.qa.disposable=84-db \
 --tmpfs /tmp:rw,nosuid,nodev,mode=1777 --user postgres --entrypoint bash \
 sha256:b3bfedb107413abb3b8cb0d0874b0414a1dceb3d55bc0c778de6ad22d1f7dc86 -ec '
    export LC_ALL=C
    mkdir -m 700 /tmp/sgt-test
    initdb -D /tmp/sgt-test/db --auth=trust --username=postgres --encoding=UTF8 --no-sync >/dev/null
    exec postgres -D /tmp/sgt-test/db -c listen_addresses=127.0.0.1 -k /tmp/sgt-test
  ')
for ((t=0;t<50;t++)); do
 if docker exec "$db" pg_isready -q -h /tmp/sgt-test; then break; fi
 sleep .2
done
python3 -u isolated.py "$db" init
export PGRST_JWT_SECRET="$(python3 -c 'import secrets;print(secrets.token_hex(32))')"
api=$(docker run -d --pull never --read-only --cap-drop ALL --network "container:$db" \
  -e PGRST_DB_URI=postgresql://authenticator@127.0.0.1/postgres -e PGRST_JWT_SECRET \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_DB_SCHEMAS=public -e PGRST_SERVER_HOST=127.0.0.1 \
  sha256:b574528fe109c8343c1247155734d03df8c34b462f342dca0ccc20244fc36ef9)
for ((t=0;t<50;t++)); do
 if docker exec "$db" curl -fs -o /dev/null http://127.0.0.1:3000/; then break; fi
 sleep .2
done
python3 -u isolated.py "$db" rpc
