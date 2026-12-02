#!/usr/bin/env bash
# Runs only on the selected existing Linux deployment host, via deploy-webhook.sh.
set -euo pipefail
umask 077
host=${1:?}; revision=${2:?}; archive=${3:?}
[[ $EUID == 0 && "$host" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*[a-zA-Z0-9]$ && "$revision" =~ ^[a-f0-9]{40}$ ]] || exit 1
for executable in node npm systemctl caddy curl tar flock; do command -v "$executable" >/dev/null; done
exec 9>/run/lock/bellview-retell-deploy.lock
flock -n 9 || { echo 'Another webhook deployment is running.' >&2; exit 1; }
node -e 'if(Number(process.versions.node.split(".")[0])<24)process.exit(1)'
node_bin=$(command -v node)
[[ "$node_bin" =~ ^/[a-zA-Z0-9_./-]+$ ]] || exit 1
[[ -f /etc/bellview/retell-webhook.env && ! -L /etc/bellview/retell-webhook.env ]] || { echo 'Provision the real Retell key in /etc/bellview/retell-webhook.env first.' >&2; exit 1; }
[[ $(stat -c '%a:%u' /etc/bellview/retell-webhook.env) == '600:0' ]] || { echo 'Runtime secret file must be root-owned mode 0600.' >&2; exit 1; }
# Do not replace an existing site's reverse-proxy configuration.
grep -Eq '^[[:space:]]*import[[:space:]]+(/etc/caddy/)?conf\.d/\*' /etc/caddy/Caddyfile || {
  echo 'Existing Caddyfile must import conf.d/*. Add that import without changing existing sites.' >&2; exit 1;
}
id bellview >/dev/null 2>&1 || useradd --system --home-dir /var/lib/bellview --shell /usr/sbin/nologin bellview
install -d -m 0755 /opt/bellview /opt/bellview/releases /etc/caddy/conf.d
install -d -m 0750 -o root -g bellview /etc/bellview
install -d -m 0750 -o root -g bellview /var/lib/bellview
install -d -m 0700 -o bellview -g bellview /var/lib/bellview/operations
release="/opt/bellview/releases/$revision"
if [[ ! -e "$release/.installed" ]]; then
  install -d -m 0755 "$release"
  tar -xzf "$archive" -C "$release"
  (cd "$release" && npm ci --omit=dev --workspaces=false --ignore-scripts --no-audit --no-fund)
  touch "$release/.installed"
fi
# Code is readable but never writable by the HTTP service user.
chmod -R a+rX,go-w "$release"
if [[ ! -e /etc/bellview/retell-webhook.json ]]; then
  install -m 0640 -o root -g bellview "$release/bellview/operations/deploy/retell-webhook.config.json" /etc/bellview/retell-webhook.json
fi
export BELLVIEW_WEBHOOK_CONFIG=/etc/bellview/retell-webhook.json
# Check schema and locally available signing material without revealing values.
"$node_bin" --env-file=/etc/bellview/retell-webhook.env --input-type=module - "$release" <<'JS'
const {loadConfig,runtimeKey}=await import(`${process.argv[2]}/bellview/operations/retell-webhook.mjs`);
const config=loadConfig(process.env.BELLVIEW_WEBHOOK_CONFIG);runtimeKey();
if(config.port!==3100||config.host!=='127.0.0.1')throw Error('Deployment template requires loopback port 3100');
JS
stamp="$(date -u +%Y%m%dT%H%M%SZ)-$$"
backup="/var/lib/bellview/deployments/$stamp"
install -d -m 0700 "$backup"
previous=$(readlink /opt/bellview/current || true)
unit=/etc/systemd/system/bellview-retell-webhook.service
proxy=/etc/caddy/conf.d/bellview-retell.caddy
[[ ! -e "$unit" ]] || cp -p "$unit" "$backup/service"
[[ ! -e "$proxy" ]] || cp -p "$proxy" "$backup/proxy"
rollback() {
  trap - ERR
  systemctl stop bellview-retell-webhook || true
  if [[ -n "$previous" ]]; then ln -sfn "$previous" /opt/bellview/current; fi
  if [[ -f "$backup/service" ]]; then cp -p "$backup/service" "$unit"; else rm -f "$unit"; fi
  if [[ -f "$backup/proxy" ]]; then cp -p "$backup/proxy" "$proxy"; else rm -f "$proxy"; fi
  systemctl daemon-reload
  if [[ -n "$previous" && -f "$unit" ]]; then systemctl restart bellview-retell-webhook; else systemctl disable bellview-retell-webhook || true; fi
  caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy || true
  echo "Deployment failed; previous service/proxy restored. Evidence: $backup" >&2
  exit 1
}
trap rollback ERR
sed "s|@NODE@|$node_bin|g" "$release/bellview/operations/deploy/bellview-retell-webhook.service" > "$unit"
chmod 0644 "$unit"
sed "s|@HOST@|$host|g" "$release/bellview/operations/deploy/retell-webhook.Caddyfile" > "$proxy"
chmod 0644 "$proxy"
caddy validate --config /etc/caddy/Caddyfile
ln -sfn "$release" /opt/bellview/current
systemctl daemon-reload
systemctl enable --now bellview-retell-webhook
systemctl restart bellview-retell-webhook
for attempt in {1..20}; do
  if curl --silent --fail --max-time 2 http://127.0.0.1:3100/healthz >/dev/null; then break; fi
  sleep 1
done
curl --silent --show-error --fail --max-time 5 http://127.0.0.1:3100/healthz >/dev/null
systemctl reload caddy
url="https://$host/api/webhooks/retell"
agent_id=agent_0c6dfa4f4ca8ff64505fd4ca70
# TLS issuance may need a moment. No insecure TLS mode or preview tunnel is used.
curl --silent --show-error --fail --retry 5 --retry-delay 2 --retry-all-errors --max-time 5 "https://$host/healthz" >/dev/null
"$node_bin" --env-file=/etc/bellview/retell-webhook.env "$release/bellview/operations/webhook-probe.mjs" "$url" "$agent_id" "$backup/probe.json"
# Leave the verified endpoint available if the final API update is uncertain.
# Its prior Retell settings are written to backup before mutation; no blind retry.
trap - ERR
"$node_bin" --env-file=/etc/bellview/retell-webhook.env "$release/bellview/operations/webhook-connect.mjs" "$agent_id" "$backup/probe.json" "$backup/retell-before.json"
printf 'Verified Retell Agent Level Webhook URL: %s\nRelease: %s\nRecovery evidence: %s\n' "$url" "$revision" "$backup"
