# Configuration files

| File | Purpose |
|------|---------|
| `robberbarons.example.json` | every setting with its default (except `dataDir`, set for a system install). Copy to `/etc/robberbarons/config.json`. |
| `robberbarons.tls.example.json` | HTTPS on 443 with an HTTP→HTTPS redirect on 80 and Let's Encrypt webroot challenges. Only the keys that differ from the defaults. |
| `arcade-entry.json` | ready-to-paste game entry for the `games` list of the [arcade launcher](https://github.com/rom/arcadelauncher) `configs/arcade.json`. |

## Where settings come from

Later sources win:

1. built-in defaults
2. the JSON file given with `-config FILE` (or `ROBBERBARONS_CONFIG=FILE`).
   No file is read unless you name one. Unknown keys are errors, so typos
   never go unnoticed. A file may contain only the keys you want to change.
3. environment variables `ROBBERBARONS_<KEY>`: the JSON key in upper snake
   case, nested keys joined with `_` (`dataDir` → `ROBBERBARONS_DATA_DIR`,
   `sandbox.seccomp` → `ROBBERBARONS_SANDBOX_SECCOMP`)
4. command-line flags (`-data-dir`, `-sandbox-seccomp false`, ...)

Lists (`trustedProxies`, `frameAncestors`) are JSON arrays in the file and
comma separated in environment variables and flags. Durations are strings
such as `"15s"`, `"2m"` or a number of seconds. Boolean flags always take a
value: `-sandbox-landlock=false` or `-sandbox-landlock false`.

```bash
robberbarons -config /etc/robberbarons/config.json -print-config   # effective settings
robberbarons -config /etc/robberbarons/config.json -check-config   # validate only
```

## All settings

| Key | Flag | Environment | Default | Meaning |
|-----|------|-------------|---------|---------|
| `listen` | `-listen` | `ROBBERBARONS_LISTEN` | `0.0.0.0` | listen address. `127.0.0.1` for local only (behind a proxy or the arcade), `::` for IPv6 + IPv4. |
| `port` | `-port` | `ROBBERBARONS_PORT` | `8095` | TCP port of the game. Ports below 1024 need `CAP_NET_BIND_SERVICE` (see INSTALL.md). |
| `dataDir` | `-data-dir` | `ROBBERBARONS_DATA_DIR` | `./data` | persistent data: `scores.json` (the hall of fame). Created with mode 0700. |
| `webDir` | `-web-dir` | `ROBBERBARONS_WEB_DIR` | empty | serve the browser client from this directory instead of the copy embedded in the binary. For client development: edits show up on reload. |
| `tlsCert` | `-tls-cert` | `ROBBERBARONS_TLS_CERT` | empty | PEM certificate chain. HTTPS is on when `tlsCert` and `tlsKey` are both set. |
| `tlsKey` | `-tls-key` | `ROBBERBARONS_TLS_KEY` | empty | PEM private key. Both files are re-read on `SIGHUP` (`systemctl reload robberbarons`). |
| `redirectHTTPPort` | `-redirect-http-port` | `ROBBERBARONS_REDIRECT_HTTP_PORT` | `0` (off) | with TLS: also listen on this port with plain HTTP and redirect everything to HTTPS (`301`). Typically `80`. |
| `acmeWebroot` | `-acme-webroot` | `ROBBERBARONS_ACME_WEBROOT` | empty | serve `/.well-known/acme-challenge/*` from `<dir>/.well-known/acme-challenge/` on the redirect port, for `scripts/letsencrypt.sh -w <dir>`. Needs `redirectHTTPPort`. |
| `trustedProxies` | `-trusted-proxies` | `ROBBERBARONS_TRUSTED_PROXIES` | none | CIDRs or IPs of reverse proxies whose `X-Forwarded-For` / `X-Forwarded-Proto` are believed (client IP for logs and rate limits; scheme for the same-origin check). The arcade passes `127.0.0.1/32,::1/128`. |
| `logLevel` | `-log-level` | `ROBBERBARONS_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`. `/healthz` requests are logged at `debug`. |
| `logFormat` | `-log-format` | `ROBBERBARONS_LOG_FORMAT` | `text` | `text` or `json` (for log shippers). Logs go to stderr (the journal under systemd). |
| `defaultLanguage` | `-default-language` | `ROBBERBARONS_DEFAULT_LANGUAGE` | `en` | language for players who have not chosen one: `en` or `sv`. |
| `defaultDifficulty` | `-default-difficulty` | `ROBBERBARONS_DEFAULT_DIFFICULTY` | `normal` | `supereasy`, `easy`, `normal`, `hard`, `superhard`, `insane`. |
| `defaultView` | `-default-view` | `ROBBERBARONS_DEFAULT_VIEW` | `2d` | `2d` or `3d`. |
| `demoIdleSeconds` | `-demo-idle-seconds` | `ROBBERBARONS_DEMO_IDLE_SECONDS` | `60` | the demo starts after this many idle seconds on the title screen; `0` disables the automatic demo (it can still be started from the menu). |
| `maxScoresPerDifficulty` | `-max-scores-per-difficulty` | `ROBBERBARONS_MAX_SCORES_PER_DIFFICULTY` | `100` | entries kept per difficulty (10–10000). The game shows the top 10. |
| `scoreRateLimit` | `-score-rate-limit` | `ROBBERBARONS_SCORE_RATE_LIMIT` | `6` | score submissions per minute and client IP (token bucket, burst = same number). `0` = unlimited. |
| `maxBodyBytes` | `-max-body-bytes` | `ROBBERBARONS_MAX_BODY_BYTES` | `8192` | largest accepted request body (512–1048576). |
| `readTimeout` | `-read-timeout` | `ROBBERBARONS_READ_TIMEOUT` | `15s` | HTTP read timeout (1s–1h). |
| `writeTimeout` | `-write-timeout` | `ROBBERBARONS_WRITE_TIMEOUT` | `30s` | HTTP write timeout. |
| `idleTimeout` | `-idle-timeout` | `ROBBERBARONS_IDLE_TIMEOUT` | `2m` | keep-alive idle timeout. |
| `shutdownTimeout` | `-shutdown-timeout` | `ROBBERBARONS_SHUTDOWN_TIMEOUT` | `10s` | grace period for open requests on SIGINT/SIGTERM. |
| `frameAncestors` | `-frame-ancestors` | `ROBBERBARONS_FRAME_ANCESTORS` | `['self']` | who may show the game in a frame (CSP `frame-ancestors`): `'self'`, `'none'` or origins such as `https://arcade.example.com`, `https://*.example.com`, `http://localhost:*`. These origins may also submit scores. The arcade gateway rewrites this directive itself, so nothing is needed for it. |
| `sandbox.noNewPrivs` | `-sandbox-no-new-privs` | `ROBBERBARONS_SANDBOX_NO_NEW_PRIVS` | `true` | set `no_new_privs`. Always set when Landlock or seccomp is on. |
| `sandbox.landlock` | `-sandbox-landlock` | `ROBBERBARONS_SANDBOX_LANDLOCK` | `true` | Landlock file system and network confinement. |
| `sandbox.seccomp` | `-sandbox-seccomp` | `ROBBERBARONS_SANDBOX_SECCOMP` | `true` | seccomp-BPF system call deny list. |
| `sandbox.dropCapabilities` | `-sandbox-drop-capabilities` | `ROBBERBARONS_SANDBOX_DROP_CAPABILITIES` | `true` | drop every Linux capability after the ports are open. |

Command-line only:

| Flag | Meaning |
|------|---------|
| `-config FILE` | JSON configuration file (also `ROBBERBARONS_CONFIG`). |
| `-print-config` | print the effective configuration as JSON and exit. |
| `-check-config` | validate and exit (used by `ExecStartPre` in the systemd unit). |
| `-sandbox-check` | open the ports, apply the sandbox, probe every layer, print a report and exit (status 1 when a layer failed). |
| `-no-sandbox` | turn every sandbox layer off (debugging only; also `ROBBERBARONS_NO_SANDBOX=true`). |
| `-version` | print the version. |
| `-h`, `-help` | help with every flag, its key, environment variable and default. |

## The arcade entry

`arcade-entry.json` is one object for the `games` array of the arcade
launcher's `configs/arcade.json`. The launcher starts the game as

```
robberbarons -listen 127.0.0.1 -port <port> -data-dir <data> -trusted-proxies 127.0.0.1/32,::1/128
```

and reads the hall of fame from `/api/scores?difficulty=all&limit=50`.
See [docs/INSTALL.md](../docs/INSTALL.md#arcade-launcher) for the steps.
