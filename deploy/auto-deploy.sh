#!/usr/bin/env bash
# Runs from cron every 5 minutes on the server: if GitHub main has a new commit, deploy it.
# Never touches other stacks (deploy.sh rebuilds only the gst-invoice compose project).
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>/tmp/gst-invoice-autodeploy.lock
flock -n 9 || exit 0   # a deploy is already running
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] && exit 0
echo "[$(date '+%F %T')] new commit $(git rev-parse --short origin/main) — deploying"
bash deploy/deploy.sh
echo "[$(date '+%F %T')] done"
