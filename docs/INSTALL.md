# Installing and running Robber Barons

Robber Barons is one static Go binary. The browser client (HTML, CSS,
JavaScript, three.js, art and sound) is embedded in it, so a single file
is all a server needs. It runs on its own or as a game of the
[arcade launcher](https://github.com/rom/arcadelauncher).

- [Build from source](#build-from-source)
- [Run it](#run-it)
- [Configuration](#configuration)
- [HTTPS](#https)
- [Install as a systemd service](#install-as-a-systemd-service)
- [Behind a reverse proxy](#behind-a-reverse-proxy)
- [Docker](#docker)
- [Arcade launcher](#arcade-launcher)
- [Troubleshooting](#troubleshooting)

## Build from source

Requirements: Go 1.24 or newer, `make`, `git`. No cgo, no other
dependencies: only the Go standard library is used.

```bash
git clone https://github.com/rom/RobberBarons.git
cd RobberBarons
make build          # -> bin/robberbarons (static, CGO_ENABLED=0, -trimpath)
make check          # gofmt check, go vet, unit tests
```

| Target | What it does |
|--------|--------------|
| `make build` | builds `bin/robberbarons`, version from `git describe` (or `dev`) |
| `make run ARGS="-port 9000"` | builds and runs with `./data` as data directory |
| `make test` / `make vet` / `make fmt` | tests, vet, formatting |
| `make lint` | `bash -n` and `shellcheck` on all scripts |
| `make install` | builds and runs `sudo scripts/install.sh` |
| `make certs-selfsigned` | local CA and certificate in `./tls` |
| `make dist` | `dist/robberbarons-<version>-<os>-<arch>.tar.gz` + `.sha256` |
| `make clean` | removes `bin/` and `dist/` |

Cross-compile with `make build GOOS=linux GOARCH=arm64` (e.g. Raspberry Pi
4/5). The Linux sandbox supports x86_64 and aarch64.

## Run it

```bash
bin/robberbarons
```

Open <http://localhost:8095/>. Scores are stored in `./data/scores.json`.

```bash
bin/robberbarons -port 9000 -data-dir /tmp/rb
bin/robberbarons -listen 127.0.0.1 -default-language sv -default-difficulty easy
bin/robberbarons -web-dir web          # client from disk: edit, reload, no rebuild
bin/robberbarons -h                    # every flag with its env variable and default
```

Stop with Ctrl-C (SIGINT) or SIGTERM: running requests get
`shutdownTimeout` (10 s) to finish.

## Configuration

Settings come from four places; later ones win:

1. built-in defaults;
2. a JSON file named with `-config FILE` (or `ROBBERBARONS_CONFIG`). Only
   an explicitly named file is read. Unknown keys are errors;
3. environment variables `ROBBERBARONS_<KEY>`, the JSON key in upper snake
   case: `dataDir` → `ROBBERBARONS_DATA_DIR`, `sandbox.seccomp` →
   `ROBBERBARONS_SANDBOX_SECCOMP`;
4. command-line flags: `-data-dir`, `-sandbox-seccomp=false`, ...

```bash
bin/robberbarons -config configs/robberbarons.example.json -print-config
bin/robberbarons -config /etc/robberbarons/config.json -check-config
```

| Key | Flag | Default | Meaning |
|-----|------|---------|---------|
| `listen` | `-listen` | `0.0.0.0` | listen address |
| `port` | `-port` | `8095` | game port |
| `dataDir` | `-data-dir` | `./data` | where `scores.json` lives |
| `webDir` | `-web-dir` | | serve the client from disk (development) |
| `tlsCert`, `tlsKey` | `-tls-cert`, `-tls-key` | | HTTPS when both are set; re-read on SIGHUP |
| `redirectHTTPPort` | `-redirect-http-port` | `0` | extra plain-HTTP port redirecting to HTTPS |
| `acmeWebroot` | `-acme-webroot` | | ACME http-01 files served on the redirect port |
| `trustedProxies` | `-trusted-proxies` | | proxies whose `X-Forwarded-For`/`-Proto` count |
| `logLevel`, `logFormat` | `-log-level`, `-log-format` | `info`, `text` | `debug`…`error`; `text` or `json` |
| `defaultLanguage` | `-default-language` | `en` | `en` or `sv` |
| `defaultDifficulty` | `-default-difficulty` | `normal` | `supereasy` `easy` `normal` `hard` `superhard` `insane` |
| `defaultView` | `-default-view` | `2d` | `2d` or `3d` |
| `demoIdleSeconds` | `-demo-idle-seconds` | `60` | idle time before the demo; `0` = never |
| `maxScoresPerDifficulty` | `-max-scores-per-difficulty` | `100` | stored entries per difficulty (top 10 shown) |
| `scoreRateLimit` | `-score-rate-limit` | `6` | submissions per minute and IP; `0` = unlimited |
| `maxBodyBytes` | `-max-body-bytes` | `8192` | largest request body |
| `readTimeout`, `writeTimeout`, `idleTimeout` | `-read-timeout`, ... | `15s`, `30s`, `2m` | HTTP timeouts |
| `shutdownTimeout` | `-shutdown-timeout` | `10s` | graceful shutdown |
| `frameAncestors` | `-frame-ancestors` | `'self'` | who may frame the game (CSP) |
| `sandbox.noNewPrivs` | `-sandbox-no-new-privs` | `true` | see [SECURITY.md](SECURITY.md) |
| `sandbox.landlock` | `-sandbox-landlock` | `true` | |
| `sandbox.seccomp` | `-sandbox-seccomp` | `true` | |
| `sandbox.dropCapabilities` | `-sandbox-drop-capabilities` | `true` | |

Every key is described in detail in [configs/README.md](../configs/README.md).
Extra flags: `-config`, `-print-config`, `-check-config`, `-sandbox-check`,
`-no-sandbox`, `-version`, `-h`.

## HTTPS

### Self-signed (LAN, testing)

```bash
scripts/gen-selfsigned.sh -o tls localhost game.lan 192.168.1.20
bin/robberbarons -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem -port 8443
```

Arguments are the host names and IP addresses the certificate is valid
for (default: localhost, this host's name, 127.0.0.1, ::1). The script
creates a private CA (`tls/ca.pem`, 10 years) and a server certificate
(397 days, the longest browsers accept). Import `ca.pem` into the browser
or operating system trust store once. Running the script again reuses the
CA, so renewed certificates are trusted at once. `-k rsa` makes RSA 3072
keys instead of ECDSA P-256; `-d DAYS` changes the lifetime.

For a system install write straight into the service's directory:

```bash
sudo scripts/gen-selfsigned.sh -o /etc/robberbarons/tls game.lan 192.168.1.20
sudo systemctl reload robberbarons
```

The key gets group `robberbarons` and mode 0640.

### Let's Encrypt

The host must be reachable from the internet under its DNS name.

```bash
# 1. no downtime: the running game answers the challenge (recommended)
sudo scripts/letsencrypt.sh -d game.example.com -m you@example.com -w /var/lib/robberbarons/acme

# 2. standalone: certbot listens on port 80 itself (port 80 must be free)
sudo scripts/letsencrypt.sh -d game.example.com -m you@example.com

# 3. DNS challenge, also for wildcards; no open port needed
sudo scripts/letsencrypt.sh -d game.example.com --dns cloudflare --dns-credentials /root/.secrets/cloudflare.ini
```

The script uses certbot, installs the certificate into
`/etc/robberbarons/tls` (key readable by group `robberbarons` only) and
installs a deploy hook (`/etc/letsencrypt/renewal-hooks/deploy/robberbarons.sh`)
that copies renewed certificates atomically and runs
`systemctl reload robberbarons`. The reload sends SIGHUP; the server swaps
the certificate without dropping players. certbot's own timer renews.
`-s` uses the staging CA for tests.

For mode 1, the configuration needs (see `configs/robberbarons.tls.example.json`):

```json
{
  "port": 443,
  "tlsCert": "/etc/robberbarons/tls/fullchain.pem",
  "tlsKey": "/etc/robberbarons/tls/privkey.pem",
  "redirectHTTPPort": 80,
  "acmeWebroot": "/var/lib/robberbarons/acme"
}
```

Ports 80 and 443 need `CAP_NET_BIND_SERVICE`: in
`robberbarons.service` uncomment the two `CAP_NET_BIND_SERVICE` lines and
the `SocketBindAllow=tcp:443` / `tcp:80` lines, and set `PrivateUsers=no`.
The server drops the capability right after binding. Alternatively keep
8095 and put a reverse proxy in front.

## Install as a systemd service

```bash
make build
sudo scripts/install.sh            # -p PORT, -c CONFIG, -S (no SELinux), -A (no AppArmor), -n (do not start)
```

The installer:

- creates the system user and group `robberbarons` (no shell, no home);
- installs `/usr/local/bin/robberbarons`;
- creates `/etc/robberbarons` (`root:robberbarons`, 0750) with
  `config.json` (kept on upgrades) and `tls/`, and
  `/var/lib/robberbarons` (0700) for the scores;
- installs `robberbarons.service` and the certificate watcher
  `robberbarons-certs-reload.path`;
- builds and loads the SELinux module (when SELinux is enabled and
  `selinux-policy-devel` is installed) or loads the AppArmor profile (when
  AppArmor is active);
- validates the configuration and starts the service.

```bash
systemctl status robberbarons
journalctl -u robberbarons -f
sudo systemctl reload robberbarons                     # re-read TLS certificate
systemd-analyze security robberbarons.service          # exposure score
sudo runuser -u robberbarons -- /usr/local/bin/robberbarons \
     -config /etc/robberbarons/config.json -sandbox-check
```

When you change `port` or `redirectHTTPPort`, also update the
`SocketBindAllow=` lines of the unit (and run
`sudo deploy/selinux/build.sh <port>` on SELinux systems).

Uninstall with `sudo scripts/uninstall.sh` (keeps configuration and
scores) or `sudo scripts/uninstall.sh --purge` (removes everything,
including the user).

## Behind a reverse proxy

Listen on loopback and tell the game which proxy to trust, so logs and
rate limits see the real client IP and the same-origin check sees `https`:

```bash
robberbarons -listen 127.0.0.1 -port 8095 -trusted-proxies 127.0.0.1/32,::1/128
```

nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8095;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Caddy: `reverse_proxy 127.0.0.1:8095` (sets the headers itself).

Keep the `Host` header: score submissions are only accepted from the
page's own origin (or the `frameAncestors` origins). To embed the game in
another site, add that site's origin to `frameAncestors`.

## Docker

```bash
docker build -f deploy/docker/Dockerfile -t robberbarons --build-arg VERSION=$(git describe --always) .
docker run --rm -p 8095:8095 --read-only --cap-drop ALL \
  --security-opt no-new-privileges -v robberbarons-data:/data robberbarons
```

or `docker compose -f deploy/docker/compose.yaml up -d --build`. The image
is distroless (no shell), runs as `nonroot` and needs no writable root
file system. Configure it with `ROBBERBARONS_*` environment variables.

## Arcade launcher

Robber Barons is ready to be a game of the
[arcade launcher](https://github.com/rom/arcadelauncher). The launcher
starts it on a loopback port, proxies it to its own origin, checks
`/healthz`, collects the hall of fame from
`/api/scores?difficulty=all&limit=50` and shows its "round over" panel when
the game POSTs `/api/scores`. Inside the arcade the game opens in the
arcade's language (it stores the player's choice in `localStorage` key
`robberbarons.settings.v1`, field `lang`, which the launcher's bridge
sets) and the arcade's key mapping and gamepad support apply. **Back to
the arcade** (hold Esc, the ⏏ button, Select + Start) is handled by the
launcher; a short Esc still reaches the game and pauses it.

Step by step, in the arcade launcher's checkout:

1. **Add the catalog entry.** Copy the object from this repository's
   [`configs/arcade-entry.json`](../configs/arcade-entry.json) into the
   `games` array of the launcher's `configs/arcade.json` (or your
   `/etc/arcade/config.json`):

   ```bash
   jq --slurpfile g /path/to/RobberBarons/configs/arcade-entry.json \
      '.games += $g' configs/arcade.json > configs/arcade.json.new \
      && mv configs/arcade.json.new configs/arcade.json
   ```

2. **Add the cover image.** Copy `docs/images/arcade-cover.jpg` of this
   repository to the launcher's `web/img/covers/robberbarons.jpg`:

   ```bash
   cp /path/to/RobberBarons/docs/images/arcade-cover.jpg web/img/covers/robberbarons.jpg
   ```

3. **Build and install the game** into the launcher's games directory
   (`games/robberbarons/robberbarons`). The script clones
   `https://github.com/rom/RobberBarons`, runs `make build` and installs
   `bin/robberbarons`:

   ```bash
   scripts/build-games.sh robberbarons
   ```

4. **Check and restart** the launcher:

   ```bash
   bin/arcade -config configs/arcade.json -check-config
   sudo systemctl restart arcade        # or start bin/arcade again
   ```

The launcher passes
`-listen 127.0.0.1 -port <port> -data-dir <data> -trusted-proxies 127.0.0.1/32,::1/128`,
so the game's scores live in the launcher's data directory
(`games/robberbarons/scores.json`). The game's own sandbox stacks on top
of the launcher's; the gateway rewrites the game's CSP `frame-ancestors`
to the launcher origin, so no configuration change is needed in the game.

## Troubleshooting

| Symptom | Check |
|---------|-------|
| `listen ...: address already in use` | another program uses the port: `ss -ltnp 'sport = :8095'`, or pick `-port`. |
| `listen ...: permission denied` on 80/443 | capability missing, see [HTTPS](#lets-encrypt). |
| Scores are not saved, `403` in the log | the page's origin differs from the `Host` the server sees (proxy without `Host` header, or a site framing the game that is not in `frameAncestors`). |
| `429` on submit | `scoreRateLimit` per IP reached; behind a proxy, set `trustedProxies`, else everybody shares the proxy's IP. |
| A sandbox layer says `unsupported` | old kernel or an outer sandbox (container, launcher) forbids it; the other layers still apply. Details with `-sandbox-check`. |
| `score file was corrupt` in the log | the broken file was moved aside to `scores.json.corrupt-<time>`; the game starts with an empty hall of fame. |
| Blank page, CSP errors in the browser console | a proxy injects inline scripts or rewrites the CSP. |
