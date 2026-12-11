#!/bin/sh
# DB 와 업로드 사진을 ~/backup 에 저장한다. 서버에서: sh backup.sh
set -eu
cd "$(dirname "$0")"
out="$HOME/backup"
stamp="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$out"

docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$out/db-$stamp.dump"
docker compose exec -T api sh -c 'tar -C /data -czf - uploads' > "$out/uploads-$stamp.tar.gz"
ls -lh "$out" | tail -n 3
