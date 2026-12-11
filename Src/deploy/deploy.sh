#!/bin/sh
# 처음 배포와 재배포에 같이 쓴다. 서버에서: sh deploy.sh
set -eu
cd "$(dirname "$0")"
[ -f .env ] || { echo ".env 가 없다. .env.example 을 복사해 값을 채운다." >&2; exit 1; }

git pull --ff-only
docker compose build
docker compose run --rm dbmate up
docker compose up -d
docker compose ps
