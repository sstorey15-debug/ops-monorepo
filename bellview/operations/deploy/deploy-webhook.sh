#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."

if [[ ${1:-} == --help ]]; then
  cat <<'HELP'
Deploy the current committed checkout to an existing Linux server:
  BELLVIEW_DEPLOY_SSH=deploy@your-server BELLVIEW_WEBHOOK_HOST=your-public-host npm run webhook:deploy
Requires Node 24+, npm, systemd, Caddy, passwordless deployment sudo, public DNS/TLS,
and /etc/bellview/retell-webhook.env containing the real runtime Retell key(s).
See bellview/operations/WEBHOOK.md. No hosting is purchased and no calls are placed.
HELP
  exit 0
fi

target=${BELLVIEW_DEPLOY_SSH:?Set BELLVIEW_DEPLOY_SSH to the existing server SSH target}
host=${BELLVIEW_WEBHOOK_HOST:?Set BELLVIEW_WEBHOOK_HOST to the public DNS hostname}
[[ "$target" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.@:-]*$ ]] || { echo 'Invalid SSH target' >&2; exit 1; }
[[ "$host" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*[a-zA-Z0-9]$ ]] || { echo 'Invalid public hostname' >&2; exit 1; }
node --input-type=module - "$host" <<'JS'
import {webhookUrl} from './bellview/operations/webhook-probe.mjs';
webhookUrl(`https://${process.argv[2]}/api/webhooks/retell`);
JS
[[ -z $(git status --porcelain --untracked-files=normal) ]] || { echo 'Commit the reviewed changes before deployment; only committed files are packaged.' >&2; exit 1; }
npm run webhook:check
revision=$(git rev-parse HEAD)
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || exit 1
local_dir=$(mktemp -d)
remote_dir=''
cleanup() {
  rm -rf -- "$local_dir"
  if [[ "$remote_dir" =~ ^/tmp/bellview-webhook\.[a-zA-Z0-9]+$ ]]; then
    ssh -o BatchMode=yes "$target" "rm -rf -- '$remote_dir'" || true
  fi
}
trap cleanup EXIT
# git archive excludes every ignored secret, database, transcript and local file.
git archive --format=tar.gz HEAD > "$local_dir/source.tar.gz"
remote_dir=$(ssh -o BatchMode=yes "$target" 'mktemp -d /tmp/bellview-webhook.XXXXXXXX')
[[ "$remote_dir" =~ ^/tmp/bellview-webhook\.[a-zA-Z0-9]+$ ]] || { echo 'Unexpected remote staging path' >&2; exit 1; }
scp -q "$local_dir/source.tar.gz" bellview/operations/deploy/install-webhook.sh "$target:$remote_dir/"
ssh -o BatchMode=yes "$target" "sudo -n bash '$remote_dir/install-webhook.sh' '$host' '$revision' '$remote_dir/source.tar.gz'"
