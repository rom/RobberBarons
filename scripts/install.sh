#!/usr/bin/env bash
# install.sh - install Robber Barons as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [options]
#   -b FILE     binary to install            (default: bin/robberbarons)
#   -c FILE     configuration to install as /etc/robberbarons/config.json
#               (default: keep an existing one, else write a fresh one)
#   -p PORT     port for a freshly written configuration (default: 8095)
#   -S          skip SELinux policy module even if SELinux is enabled
#   -A          skip AppArmor profile even if AppArmor is enabled
#   -n          do not enable/start the service
#   -h          this help
#
# What it does:
#   - creates the system user and group "robberbarons" (no shell, no home)
#   - installs /usr/local/bin/robberbarons
#   - creates /etc/robberbarons (root:robberbarons 0750) with config.json and
#     tls/, and /var/lib/robberbarons (robberbarons 0700) for the scores
#   - installs the systemd units (service + certificate reload watcher)
#   - builds and loads the SELinux module (needs selinux-policy-devel) or
#     loads the AppArmor profile, when those are active and tools present
#   - checks the configuration and starts the service
# Run it again to upgrade: configuration and scores are kept.
set -euo pipefail

usage() { sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'; }

repo=$(cd "$(dirname "$0")/.." && pwd)
binary=$repo/bin/robberbarons
config=""
port=8095
selinux=1
apparmor=1
start=1
while getopts ":b:c:p:SAnh" opt; do
  case "$opt" in
    b) binary=$OPTARG ;;
    c) config=$OPTARG ;;
    p) port=$OPTARG ;;
    S) selinux=0 ;;
    A) apparmor=0 ;;
    n) start=0 ;;
    h) usage; exit 0 ;;
    :) echo "option -$OPTARG needs a value" >&2; exit 2 ;;
    *) echo "unknown option -$OPTARG (see -h)" >&2; exit 2 ;;
  esac
done

[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
[ -x "$binary" ] || { echo "binary $binary not found: run 'make build' first or pass -b" >&2; exit 1; }
[[ "$port" =~ ^[0-9]+$ ]] && [ "$port" -ge 1 ] && [ "$port" -le 65535 ] || { echo "invalid port $port" >&2; exit 2; }
[ -z "$config" ] || [ -r "$config" ] || { echo "config $config not readable" >&2; exit 1; }

user=robberbarons
bindir=/usr/local/bin
etc=/etc/robberbarons
state=/var/lib/robberbarons
docdir=/usr/local/share/doc/robberbarons
unitdir=/etc/systemd/system
have_systemd=0
[ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1 && have_systemd=1

step() { printf '==> %s\n' "$*"; }

# 1. user and group
if ! getent group "$user" >/dev/null; then
  step "creating group $user"
  groupadd --system "$user"
fi
if ! getent passwd "$user" >/dev/null; then
  step "creating user $user"
  nologin=$(command -v nologin || echo /usr/sbin/nologin)
  useradd --system --gid "$user" --home-dir "$state" --no-create-home --shell "$nologin" \
    --comment "Robber Barons game server" "$user"
fi

# 2. binary (atomic replace, a running service keeps its old inode)
step "installing $bindir/robberbarons"
install -d -m 0755 "$bindir"
install -m 0755 -o root -g root "$binary" "$bindir/.robberbarons.new"
mv -f "$bindir/.robberbarons.new" "$bindir/robberbarons"

# 3. directories and configuration
step "preparing $etc and $state"
install -d -m 0750 -o root -g "$user" "$etc" "$etc/tls"
install -d -m 0700 -o "$user" -g "$user" "$state"
if [ -n "$config" ]; then
  install -m 0640 -o root -g "$user" "$config" "$etc/config.json"
elif [ ! -e "$etc/config.json" ]; then
  umask 027
  cat > "$etc/config.json" <<EOF
{
  "listen": "0.0.0.0",
  "port": $port,
  "dataDir": "$state",
  "logFormat": "text",
  "logLevel": "info",
  "defaultLanguage": "en",
  "defaultDifficulty": "normal",
  "defaultView": "2d",
  "demoIdleSeconds": 60,
  "scoreRateLimit": 6,
  "frameAncestors": ["'self'"],
  "sandbox": {"noNewPrivs": true, "landlock": true, "seccomp": true, "dropCapabilities": true}
}
EOF
  chown root:"$user" "$etc/config.json"
  chmod 0640 "$etc/config.json"
else
  echo "    keeping existing $etc/config.json"
fi
if command -v runuser >/dev/null 2>&1; then
  runuser -u "$user" -- "$bindir/robberbarons" -config "$etc/config.json" -check-config
else
  "$bindir/robberbarons" -config "$etc/config.json" -check-config
fi

# 4. documentation
if [ -d "$repo/docs" ]; then
  install -d -m 0755 "$docdir"
  find "$repo/docs" -maxdepth 1 -name '*.md' -exec install -m 0644 {} "$docdir/" \;
fi

# 5. SELinux / AppArmor
if [ "$selinux" -eq 1 ] && command -v selinuxenabled >/dev/null 2>&1 && selinuxenabled; then
  if [ -f /usr/share/selinux/devel/Makefile ]; then
    step "building and loading the SELinux module"
    "$repo/deploy/selinux/build.sh" "$port"
  else
    echo "    SELinux is enabled but selinux-policy-devel is missing: module skipped" >&2
  fi
fi
if [ "$apparmor" -eq 1 ] && command -v apparmor_parser >/dev/null 2>&1 && [ -d /sys/kernel/security/apparmor ]; then
  step "loading the AppArmor profile"
  install -m 0644 "$repo/deploy/apparmor/usr.local.bin.robberbarons" /etc/apparmor.d/usr.local.bin.robberbarons
  apparmor_parser -r /etc/apparmor.d/usr.local.bin.robberbarons
fi

# 6. systemd
if [ "$have_systemd" -eq 1 ]; then
  step "installing systemd units"
  for u in robberbarons.service robberbarons-certs-reload.service robberbarons-certs-reload.path; do
    install -m 0644 "$repo/deploy/systemd/$u" "$unitdir/$u"
  done
  if [ "$port" -lt 1024 ]; then
    echo "    port $port < 1024: enable CAP_NET_BIND_SERVICE in $unitdir/robberbarons.service (see docs/INSTALL.md)" >&2
  fi
  systemctl daemon-reload
  if [ "$start" -eq 1 ]; then
    step "starting robberbarons"
    systemctl enable --now robberbarons-certs-reload.path
    systemctl enable robberbarons.service
    systemctl restart robberbarons.service
    sleep 1
    systemctl --no-pager --lines=8 status robberbarons.service || true
  fi
else
  echo "    systemd not running: start manually with" >&2
  echo "    runuser -u $user -- $bindir/robberbarons -config $etc/config.json" >&2
fi

cat <<EOF

Robber Barons is installed.
  configuration  $etc/config.json   (reload TLS: systemctl reload robberbarons)
  scores         $state/scores.json
  logs           journalctl -u robberbarons -f
  sandbox        runuser -u $user -- $bindir/robberbarons -config $etc/config.json -sandbox-check
  exposure       systemd-analyze security robberbarons.service
Open http://<this host>:$port/ and start robbing.
EOF
