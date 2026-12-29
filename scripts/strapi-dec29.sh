#!/usr/bin/env bash
set -euo pipefail
umask 077
scripts=$(dirname "$0")
unit=strapi-media360.service
app=/home/ecs-user/strapi_media360
export PATH=/opt/node-v22.23.4-linux-x64/bin:/usr/bin:/bin
test "$(systemctl show -p WorkingDirectory --value "$unit")" = "$app"
test "$(systemctl show -p User --value "$unit")" = strapi-svc
cd "$app"
exec 9>.tmp/rhp-finance-deploy.lock
flock -w 45 9
systemctl is-active --quiet "$unit"
db() { if [[ "$1" == backup ]]; then /usr/local/bin/sqlite3 -readonly "$2" ".backup $3" && test "$(/usr/local/bin/sqlite3 -readonly "$3" "PRAGMA integrity_check")" = ok; else python3 "$scripts/strapi-deploy-db.py" "$@"; fi; }
check() {
  node "$scripts/check-strapi-production.cjs" &&
  curl -fsS -o /dev/null http://127.0.0.1:1337/admin/init &&
  curl -fsS -o /dev/null http://127.0.0.1:1337/api/products
}
check
bak=$(mktemp -d "$HOME/strapi-rollback-dec29.XXXXXX")
echo "Backup $bak"
db backup .tmp/data.db "$bak/data.db"
db verify "$bak/data.db" .tmp/data.db
cp -a package.json package-lock.json build node_modules "$bak/"
echo BACKUP_COMPLETE
node "$scripts/prepare-strapi-security-20261229.cjs" "$app" "$bak/expected"
shopt -s nullglob
for p in /tmp/tmp.*/patch; do
  [[ -O "$p/.." && ! -L "$p" && -O "$p" && -s "$p/stable.json" ]] || continue
  cmp -s "$p/../package-lock.json" package-lock.json || continue
  cmp -s "$p/../package.json" package.json || continue
  node -e 'require("assert").deepStrictEqual(require(process.argv[1]),require(process.argv[2]))' "$bak/expected/package.json" "$p/package.json"
  diff -qr src "$p/src"
  diff -qr config "$p/config"
  grep -qx '_health 204' "$p/results"
  test -s "$p/build/index.html"
  candidate=$p
done
test -n "${candidate:-}" || { echo MISSING_TESTED_STAGE; exit 1; }
cp -a "$candidate"/{node_modules,build,package.json,package-lock.json,stable.json} "$bak/expected/"
cd "$bak/expected"
node -e 'const a=require("./stable.json").metadata.vulnerabilities;console.log(a);if(a.critical||a.high>4)process.exit(1)'
find build node_modules -type f ! -perm -004 -print -quit | head
cd "$app"
cmp package-lock.json "$bak/package-lock.json"
mkdir "$bak/old" "$bak/rejected"
rollback(){
  trap - EXIT
  echo ROLLBACK
  sudo -n systemctl stop "$unit"
  for f in build node_modules; do
    if [[ -d "$bak/old/$f" ]]; then
      if [[ -e "$f" ]]; then mv "$f" "$bak/rejected/"; fi
      mv "$bak/old/$f" .
    fi
  done
  cp -a "$bak"/package*.json .
  sudo -n systemctl start "$unit"
  check
  exit 1
}
sudo -n systemctl stop "$unit"
trap rollback EXIT
db backup .tmp/data.db "$bak/switch.db"
for f in build node_modules; do
  mv "$f" "$bak/old/"
  mv "$bak/expected/$f" .
done
for f in package.json package-lock.json; do cat "$bak/expected/$f" > "$f"; done
sudo -n systemctl start "$unit"
check
db verify "$bak/switch.db" .tmp/data.db
db verify-live "$bak/data.db" .tmp/data.db
cmp package-lock.json "$candidate/package-lock.json"
systemctl is-active strapi-update-check.timer
trap - EXIT
echo DEPLOYED_VERIFIED
for url in https://roseneathholidaypark.au/admin https://api.do360.com/admin/init https://api.do360.com/api/products; do curl -fsS --max-time 15 -o /dev/null -w '%{http_code}' "$url"; echo; done
