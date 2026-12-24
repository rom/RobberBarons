#!/usr/bin/env bash
# letsencrypt.sh - get and renew a Let's Encrypt certificate for Robber Barons.
#
# Usage: sudo scripts/letsencrypt.sh -d DOMAIN [-d DOMAIN]... [options]
#
# Challenge modes (pick one):
#   (default)    standalone: certbot answers on port 80 itself. Port 80 must
#                be free while it runs (stop a redirect listener first).
#   -w DIR       webroot: the running game answers the challenge. Configure
#                robberbarons with "redirectHTTPPort": 80 and
#                "acmeWebroot": DIR (no downtime, renewals just work).
#   --dns PLUGIN dns-01 via a certbot DNS plugin, e.g. --dns cloudflare
#                with --dns-credentials /root/.secrets/cloudflare.ini.
#                Needed for wildcard names; works without any open port.
# Options:
#   -d DOMAIN    host name (repeatable; the first one names the certificate)
#   -m EMAIL     account e-mail for expiry notices (recommended)
#   -t DIR       where the server reads the files (default /etc/robberbarons/tls)
#   -s           use the Let's Encrypt staging CA (testing)
#   -H           only (re)install the renewal deploy hook
#   -h           this help
#
# The deploy hook copies fullchain.pem and privkey.pem into the target
# directory (key readable by the group robberbarons only) and runs
# `systemctl reload robberbarons`, which sends SIGHUP: the server swaps the
# certificate without dropping players. certbot's own timer renews.
set -euo pipefail

usage() { sed -n '2,29p' "$0" | sed 's/^# \{0,1\}//'; }

domains=()
email=""
webroot=""
dns_plugin=""
dns_creds=""
target=/etc/robberbarons/tls
staging=0
hook_only=0
service=robberbarons
svc_group=robberbarons

while [ $# -gt 0 ]; do
  case "$1" in
    -d) domains+=("${2:?-d needs a domain}"); shift 2 ;;
    -m) email=${2:?-m needs an address}; shift 2 ;;
    -w) webroot=${2:?-w needs a directory}; shift 2 ;;
    -t) target=${2:?-t needs a directory}; shift 2 ;;
    --dns) dns_plugin=${2:?--dns needs a plugin name}; shift 2 ;;
    --dns-credentials) dns_creds=${2:?--dns-credentials needs a file}; shift 2 ;;
    -s) staging=1; shift ;;
    -H) hook_only=1; shift ;;
    -h | --help) usage; exit 0 ;;
    *) echo "unknown argument: $1 (see -h)" >&2; exit 2 ;;
  esac
done

[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
[ ${#domains[@]} -gt 0 ] || { echo "at least one -d DOMAIN is required (see -h)" >&2; exit 2; }
[ -n "$webroot" ] && [ -n "$dns_plugin" ] && { echo "-w and --dns exclude each other" >&2; exit 2; }
name_re='^(\*\.)?([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$'
for d in "${domains[@]}"; do
  [[ "$d" =~ $name_re ]] || { echo "invalid domain: $d" >&2; exit 2; }
  if [[ "$d" == \** ]] && [ -z "$dns_plugin" ]; then
    echo "wildcard $d needs the dns-01 challenge: add --dns <plugin>" >&2
    exit 2
  fi
done
[[ "$dns_plugin" =~ ^[a-z0-9-]*$ ]] || { echo "invalid DNS plugin name" >&2; exit 2; }
certname=${domains[0]#\*.}

install -d -m 0750 "$target"
getent group "$svc_group" >/dev/null 2>&1 && chgrp "$svc_group" "$target"

hook=/etc/letsencrypt/renewal-hooks/deploy/robberbarons.sh
install -d -m 0755 "$(dirname "$hook")"
cat > "$hook" <<EOF
#!/bin/sh
# Installed by Robber Barons scripts/letsencrypt.sh: copy the renewed
# certificate for the game and reload it (SIGHUP).
set -eu
live=/etc/letsencrypt/live/$certname
if [ -n "\${RENEWED_LINEAGE:-}" ] && [ "\$RENEWED_LINEAGE" != "\$live" ]; then exit 0; fi
umask 077
grp=root
getent group $svc_group >/dev/null 2>&1 && grp=$svc_group
install -m 0644 "\$live/fullchain.pem" "$target/.fullchain.pem.new"
install -m 0640 -g "\$grp" "\$live/privkey.pem" "$target/.privkey.pem.new"
mv -f "$target/.privkey.pem.new" "$target/privkey.pem"
mv -f "$target/.fullchain.pem.new" "$target/fullchain.pem"
if command -v restorecon >/dev/null 2>&1; then restorecon -R "$target" || true; fi
systemctl reload $service.service 2>/dev/null || pkill -HUP -x robberbarons || true
EOF
chmod 0755 "$hook"
echo "deploy hook: $hook"
[ "$hook_only" -eq 1 ] && exit 0

command -v certbot >/dev/null 2>&1 || {
  echo "certbot not found: install it (apt install certbot / dnf install certbot)" >&2
  exit 1
}

args=(certonly --non-interactive --agree-tos --keep-until-expiring --expand
  --cert-name "$certname" --key-type ecdsa --elliptic-curve secp256r1)
for d in "${domains[@]}"; do args+=(-d "$d"); done
if [ -n "$email" ]; then args+=(-m "$email"); else args+=(--register-unsafely-without-email); fi
[ "$staging" -eq 1 ] && args+=(--test-cert)
if [ -n "$dns_plugin" ]; then
  args+=("--dns-$dns_plugin")
  [ -n "$dns_creds" ] && args+=("--dns-$dns_plugin-credentials" "$dns_creds")
elif [ -n "$webroot" ]; then
  install -d -m 0755 "$webroot/.well-known/acme-challenge"
  args+=(--webroot -w "$webroot")
else
  args+=(--standalone --preferred-challenges http)
fi

echo "requesting a certificate for: ${domains[*]}"
certbot "${args[@]}"
RENEWED_LINEAGE=/etc/letsencrypt/live/$certname "$hook"

cat <<EOF

Installed in $target. In /etc/robberbarons/config.json set:
  "tlsCert": "$target/fullchain.pem",
  "tlsKey":  "$target/privkey.pem"${webroot:+,
  "redirectHTTPPort": 80,
  "acmeWebroot": "$webroot"}
then: systemctl restart robberbarons
Ports below 1024 (443/80) need CAP_NET_BIND_SERVICE: see docs/INSTALL.md.
Renewals run from certbot's timer; the deploy hook reloads the game.
EOF
