#!/usr/bin/env bash
set -Eeuo pipefail

BRANCH=main
sha=${1:?Missing tested website revision}
REPO_DIR="${REPO_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
LOG_DIR_NAME="${LOG_DIR_NAME:-.deploy}"
cd "$REPO_DIR"

exec 200>"/tmp/$(basename "$REPO_DIR")-deploy.lock"
flock -w 60 200

mkdir -p "$LOG_DIR_NAME"
exec > >(tee -a "$LOG_DIR_NAME/$(date '+%F_%H%M%S').log") 2>&1
test "$(git branch --show-current)" = "$BRANCH"
git fetch origin "$BRANCH"
test "$(git rev-parse origin/main)" = "$sha"
git merge --ff-only "$sha"
test "$(git rev-parse HEAD)" = "$sha"
git diff --exit-code --quiet HEAD --

build_dir=$(mktemp -d "$PWD/$LOG_DIR_NAME/build.XXXXXX")
trap 'rm -rf -- "$build_dir"' EXIT
npm ci
npm test
npm run build -- --outDir "$build_dir"
test -s "$build_dir/index.html"

test "$(git ls-remote origin refs/heads/main | cut -f1)" = "$sha"
mkdir -p dist
rsync -r --delay-updates --delete-delay "$build_dir/" dist/
echo 'RHP_DEPLOY_COMPLETE'
