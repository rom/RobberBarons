#!/usr/bin/env bash
# gen-selfsigned.sh - make a private CA and a TLS certificate for Robber Barons.
#
# Usage: scripts/gen-selfsigned.sh [options] [NAME|IP]...
#
#   NAME|IP     host names and IP addresses the certificate is valid for.
#               Default: localhost, this host's name, 127.0.0.1 and ::1.
#               "*.example.lan" style wildcards are accepted.
# Options:
#   -o DIR      output directory                   (default: ./tls)
#   -k TYPE     key type: ec (P-256) or rsa (3072)  (default: ec)
#   -d DAYS     server certificate lifetime         (default: 397, the most
#               browsers accept; the CA lives 3650 days)
#   -g GROUP    group that may read the key         (default: robberbarons if
#               it exists and you are root)
#   -n          new CA even if DIR already has one
#   -h          this help
#
# The CA in DIR (ca.pem + ca.key) is reused on later runs, so a browser that
# trusts it keeps trusting renewed certificates. Output files:
#   ca.pem         import once into the browser / OS trust store
#   ca.key         CA private key (0600, keep it safe)
#   fullchain.pem  server certificate followed by the CA
#   privkey.pem    server private key (0640)
#
# Example:
#   scripts/gen-selfsigned.sh -o tls game.lan 192.168.1.20
#   bin/robberbarons -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem -port 8443
set -euo pipefail

usage() { sed -n '2,29p' "$0" | sed 's/^# \{0,1\}//'; }

outdir=./tls
keytype=ec
days=397
group=""
newca=0
while getopts ":o:k:d:g:nh" opt; do
  case "$opt" in
    o) outdir=$OPTARG ;;
    k) keytype=$OPTARG ;;
    d) days=$OPTARG ;;
    g) group=$OPTARG ;;
    n) newca=1 ;;
    h) usage; exit 0 ;;
    :) echo "option -$OPTARG needs a value" >&2; exit 2 ;;
    *) echo "unknown option -$OPTARG (see -h)" >&2; exit 2 ;;
  esac
done
shift $((OPTIND - 1))

command -v openssl >/dev/null 2>&1 || { echo "openssl is required" >&2; exit 1; }
case "$keytype" in ec | rsa) ;; *) echo "-k must be ec or rsa" >&2; exit 2 ;; esac
[[ "$days" =~ ^[0-9]{1,4}$ ]] && [ "$days" -ge 1 ] || { echo "-d must be 1-9999" >&2; exit 2; }

dns=()
ips=()
hostname_re='^(\*\.)?([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)*[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$'
ipv4_re='^([0-9]{1,3}\.){3}[0-9]{1,3}$'
ipv6_re='^[0-9A-Fa-f:]*:[0-9A-Fa-f:.]*$'
if [ $# -eq 0 ]; then
  set -- localhost "$(hostname -f 2>/dev/null || hostname)" 127.0.0.1 ::1
fi
for arg in "$@"; do
  if [[ "$arg" =~ $ipv4_re || "$arg" =~ $ipv6_re ]]; then
    ips+=("$arg")
  elif [[ "$arg" =~ $hostname_re ]]; then
    dns+=("$arg")
  else
    echo "not a host name or IP address: $arg" >&2
    exit 2
  fi
done
[ ${#dns[@]} -gt 0 ] || dns=(localhost)

if [ -z "$group" ] && [ "$(id -u)" -eq 0 ] && getent group robberbarons >/dev/null 2>&1; then
  group=robberbarons
fi

umask 077
mkdir -p "$outdir"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

newkey() {
  if [ "$keytype" = rsa ]; then
    openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$1" 2>/dev/null
  else
    openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$1"
  fi
}

# 1. The private CA.
if [ "$newca" -eq 0 ] && [ -s "$outdir/ca.pem" ] && [ -s "$outdir/ca.key" ]; then
  echo "reusing CA $outdir/ca.pem"
else
  newkey "$work/ca.key"
  openssl req -x509 -new -key "$work/ca.key" -sha256 -days 3650 \
    -subj "/O=Robber Barons/CN=Robber Barons local CA $(date +%Y-%m-%d)" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "subjectKeyIdentifier=hash" \
    -out "$work/ca.pem"
  install -m 0600 "$work/ca.key" "$outdir/ca.key"
  install -m 0644 "$work/ca.pem" "$outdir/ca.pem"
  echo "created CA $outdir/ca.pem"
fi

# 2. The server certificate.
san=""
for n in "${dns[@]}"; do san+="DNS:$n,"; done
for i in "${ips[@]}"; do san+="IP:$i,"; done
san=${san%,}
usage_bits=digitalSignature
[ "$keytype" = rsa ] && usage_bits+=",keyEncipherment"

newkey "$work/privkey.pem"
openssl req -new -key "$work/privkey.pem" -subj "/O=Robber Barons/CN=${dns[0]}" -out "$work/server.csr"
cat > "$work/ext.cnf" <<EOF
basicConstraints=critical,CA:FALSE
keyUsage=critical,$usage_bits
extendedKeyUsage=serverAuth
subjectAltName=$san
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
EOF
openssl x509 -req -in "$work/server.csr" -CA "$outdir/ca.pem" -CAkey "$outdir/ca.key" \
  -set_serial "0x$(openssl rand -hex 16)" -days "$days" -sha256 \
  -extfile "$work/ext.cnf" -out "$work/cert.pem" 2>/dev/null
cat "$work/cert.pem" "$outdir/ca.pem" > "$work/fullchain.pem"

# Replace atomically: a running server never reads half a file.
install -m 0644 "$work/fullchain.pem" "$outdir/.fullchain.pem.new"
install -m 0640 "$work/privkey.pem" "$outdir/.privkey.pem.new"
if [ -n "$group" ]; then
  chgrp "$group" "$outdir/.privkey.pem.new"
fi
mv -f "$outdir/.privkey.pem.new" "$outdir/privkey.pem"
mv -f "$outdir/.fullchain.pem.new" "$outdir/fullchain.pem"

cat <<EOF

Certificate for: $san
  $outdir/fullchain.pem   certificate chain
  $outdir/privkey.pem     private key${group:+ (group $group)}
  $outdir/ca.pem          trust this CA once in your browser / OS

Start with:
  robberbarons -tls-cert $outdir/fullchain.pem -tls-key $outdir/privkey.pem
A running server re-reads the files on SIGHUP (systemctl reload robberbarons).
EOF
