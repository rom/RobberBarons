#!/usr/bin/env bash
# build.sh - build and load the Robber Barons SELinux module and label the
# port and files. Needs selinux-policy-devel (Fedora/RHEL) or
# selinux-policy-dev (Debian) plus policycoreutils (semanage).
#
# Usage: sudo deploy/selinux/build.sh [PORT[-PORT]]...   (default: 8095)
# 80/443 are http_port_t already, which the module allows as well.
set -euo pipefail

[ "${1:-}" = "-h" ] && { sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0; }
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
cd "$(dirname "$0")"
if [ ! -f /usr/share/selinux/devel/Makefile ]; then
  echo "SELinux development files missing: install selinux-policy-devel" >&2
  exit 1
fi
command -v semanage >/dev/null 2>&1 || { echo "semanage missing: install policycoreutils-python-utils" >&2; exit 1; }

ports=("$@")
[ ${#ports[@]} -gt 0 ] || ports=(8095)

make -f /usr/share/selinux/devel/Makefile robberbarons.pp
semodule -i robberbarons.pp

for p in "${ports[@]}"; do
  [[ "$p" =~ ^[0-9]+(-[0-9]+)?$ ]] || { echo "invalid port $p" >&2; exit 2; }
  if [ "$p" = 80 ] || [ "$p" = 443 ]; then continue; fi
  semanage port -a -t robberbarons_port_t -p tcp "$p" 2>/dev/null ||
    semanage port -m -t robberbarons_port_t -p tcp "$p"
done

for path in /usr/local/bin/robberbarons /etc/robberbarons /var/lib/robberbarons \
  /etc/systemd/system/robberbarons.service; do
  if [ -e "$path" ]; then restorecon -RF "$path"; fi
done

echo "SELinux module robberbarons loaded. Check with:"
echo "  semodule -l | grep robberbarons"
echo "  ps -eZ | grep robberbarons_t"
echo "  ausearch -m AVC -c robberbarons    (denials)"
