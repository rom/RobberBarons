#!/usr/bin/env bash
# uninstall.sh - remove the Robber Barons service installed by install.sh.
#
# Usage: sudo scripts/uninstall.sh [--purge]
#   --purge   also delete /etc/robberbarons (configuration, certificates),
#             /var/lib/robberbarons (the hall of fame) and the user
#   -h        this help
#
# Without --purge the configuration, certificates, scores and the system
# user are kept, so a later install.sh continues where you left off.
set -euo pipefail

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; }

purge=0
for arg in "$@"; do
  case "$arg" in
    --purge) purge=1 ;;
    -h | --help) usage; exit 0 ;;
    *) echo "unknown argument: $arg (see -h)" >&2; exit 2 ;;
  esac
done
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }

units=(robberbarons.service robberbarons-certs-reload.path robberbarons-certs-reload.service)
if command -v systemctl >/dev/null 2>&1; then
  for u in "${units[@]}"; do
    systemctl disable --now "$u" 2>/dev/null || true
  done
  for u in "${units[@]}"; do
    rm -f "/etc/systemd/system/$u"
  done
  systemctl daemon-reload 2>/dev/null || true
fi

rm -f /usr/local/bin/robberbarons
rm -f /etc/letsencrypt/renewal-hooks/deploy/robberbarons.sh
rm -rf /usr/local/share/doc/robberbarons

if [ -f /etc/apparmor.d/usr.local.bin.robberbarons ]; then
  if command -v apparmor_parser >/dev/null 2>&1; then
    apparmor_parser -R /etc/apparmor.d/usr.local.bin.robberbarons 2>/dev/null || true
  fi
  rm -f /etc/apparmor.d/usr.local.bin.robberbarons
fi

if command -v semodule >/dev/null 2>&1 && grep -q '^robberbarons\b' < <(semodule -l 2>/dev/null); then
  if command -v semanage >/dev/null 2>&1; then
    semanage port -l 2>/dev/null | awk '$1 == "robberbarons_port_t" { for (i = 3; i <= NF; i++) print $i }' |
      tr -d ',' | while read -r p; do semanage port -d -t robberbarons_port_t -p tcp "$p" 2>/dev/null || true; done
  fi
  semodule -r robberbarons || true
fi

if [ "$purge" -eq 1 ]; then
  rm -rf /etc/robberbarons /var/lib/robberbarons
  if getent passwd robberbarons >/dev/null; then userdel robberbarons || true; fi
  if getent group robberbarons >/dev/null; then groupdel robberbarons 2>/dev/null || true; fi
  echo "Robber Barons removed, including configuration, scores and user."
else
  echo "Robber Barons removed. Kept: /etc/robberbarons, /var/lib/robberbarons and the user (use --purge)."
fi
