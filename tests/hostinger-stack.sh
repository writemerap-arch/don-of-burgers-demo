#!/usr/bin/env bash
# Starts a Hostinger-like server (Apache + PHP + database) from the upload zip, for tests/api.cjs and tests/browser/live.cjs.
#   tests/hostinger-stack.sh <zip> mariadb 8081     or     mysql 8082
# Needs docker and an image called "hostlike": php:8.2-apache with gd, pdo_mysql, mod_headers and AllowOverride All.
set -euo pipefail
ZIP=$(realpath "$1"); KIND=$2; PORT=$3; NET=shop-$KIND; DIR=${TMPDIR:-/tmp}/shop-$KIND
docker rm -f "web-$KIND" "db-$KIND" >/dev/null 2>&1 || true
docker network create "$NET" >/dev/null 2>&1 || true
rm -rf "$DIR"; mkdir -p "$DIR"; unzip -q "$ZIP" -d "$DIR"; chown -R 33:33 "$DIR"
[[ $KIND == mysql ]] && IMG=mysql:8.0 || IMG=mariadb:11.4
docker run -d --name "db-$KIND" --network "$NET" -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=u1_orders -e MYSQL_USER=u1_shop -e MYSQL_PASSWORD='p@ss "w$rd' "$IMG" >/dev/null
docker run -d --name "web-$KIND" --network "$NET" -p "127.0.0.1:$PORT:80" -v "$DIR:/var/www/html" hostlike >/dev/null
for _ in $(seq 1 45); do docker exec "db-$KIND" sh -c "(mysql -h127.0.0.1 -uu1_shop -p'p@ss \"w\$rd' u1_orders -e 'select 1' || mariadb -h127.0.0.1 -uu1_shop -p'p@ss \"w\$rd' u1_orders -e 'select 1')" >/dev/null 2>&1 && break; sleep 1; done
echo "$KIND ready on http://127.0.0.1:$PORT  code $(sed -n "s/^return '\(.*\)';/\1/p" "$DIR/api/setup-code.php")"
