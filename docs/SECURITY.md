# Security

Robber Barons is a game, but it is also a network service that strangers
can reach. It is built so that a bug in it is hard to exploit and, if
exploited anyway, gains an attacker almost nothing. This document lists
the threats, every protection layer, and how to verify each one.

## Threat model

**What is worth protecting**

- the host the game runs on (other services, files, credentials);
- the TLS private key;
- the integrity of the hall of fame (no fake or offensive entries);
- the players' browsers (no script injection through names, no
  clickjacking, no data leaving the origin);
- availability (the game should survive floods and junk input).

**Attackers**

- anyone on the network who can send HTTP requests (spam, oversized or
  malformed bodies, forged scores, path traversal, slow clients);
- malicious web pages visited by a player (cross-site requests,
  framing);
- a player abusing the name field (control or bidi characters, invisible
  names, markup);
- an attacker who found a memory-safety or logic bug and runs code inside
  the process (the sandbox exists for this case).

**Out of scope**

- cheating by a player who modifies their own browser client: scores are
  computed in the browser and can only be checked for plausibility;
- root on the host, physical access, kernel exploits.

**Attack surface**

Three API routes (`/healthz`, `GET /api/config`, `GET`/`POST /api/scores`)
and read-only static files. No accounts, sessions, cookies, uploads,
templates, database, outgoing connections or child processes. The only
file written is `scores.json`.

## Layers

| Layer | Protects against | Where |
|-------|------------------|-------|
| Memory-safe language, stdlib only | memory corruption, supply chain | Go, no third-party modules, `CGO_ENABLED=0` |
| HTTP hardening | slowloris, huge headers/bodies | timeouts, `MaxHeaderBytes`, `maxBodyBytes` |
| Input validation | forged/garbage scores, spoofed names | `internal/scores` |
| Origin check + rate limit | cross-site submissions, spam | `internal/server` |
| Security headers / CSP | XSS, clickjacking, data exfiltration | every response |
| TLS | eavesdropping, tampering | `tlsCert`/`tlsKey`, HSTS |
| no_new_privs | privilege gain through exec | `internal/sandbox` |
| capability drop | abuse of root / bind capability | `internal/sandbox` |
| Landlock | reading/writing files, new sockets | `internal/sandbox` |
| seccomp-BPF | kernel attack surface | `internal/sandbox` |
| systemd | everything above, again, from outside | `deploy/systemd` |
| SELinux / AppArmor | mandatory access control | `deploy/selinux`, `deploy/apparmor` |

The in-process sandbox and the service manager overlap on purpose: either
one alone confines the server, and each catches mistakes in the other.

### HTTP server

- `ReadHeaderTimeout` ≤ 10 s, `ReadTimeout` 15 s, `WriteTimeout` 30 s,
  `IdleTimeout` 2 min, `MaxHeaderBytes` 32 KiB: slow or huge requests are
  cut off.
- Request bodies are limited to `maxBodyBytes` (8 KiB) → `413`.
- Static files: paths are cleaned, dot-files and directories are never
  served, no directory listings, only `GET`/`HEAD`. The embedded client is
  read-only by construction (`embed.FS`).
- A panic in a handler is caught, logged and answered with `500`.
- Graceful shutdown on SIGINT/SIGTERM.

### Input validation (score submissions)

- `Content-Type: application/json` required (blocks HTML-form CSRF, which
  cannot send that type without a CORS preflight, and the server answers
  no preflights).
- Exactly one JSON object; numbers must be integers where integers are
  expected.
- `name` and `gang` are cleaned: invalid UTF-8, control (Cc), format (Cf:
  zero-width, bidi overrides such as U+202E), private-use and surrogate
  code points and blank-looking letters (U+3164 and friends) are removed,
  whitespace runs become one space, at most 3 combining marks per
  character ("Zalgo" text). Then `name` must be 1–16 characters and
  `gang` ≤ 24.
- Plausibility: level 1–40, a known difficulty,
  `0 ≤ score ≤ level × 25000 × difficulty multiplier`, `xp ≥ 0`,
  `duration ≥ level × 5 s`.
- The client renders names with `textContent`, never as HTML; the CSP
  would block injected scripts anyway.
- `scores.json` is written atomically (temp file, `fsync`, `rename`, fsync
  of the directory) with mode 0600 under a mutex, so a crash or power
  loss never leaves half a file. A corrupt file is moved aside, not
  trusted.

### Origin check and rate limit

- A `POST /api/scores` with an `Origin` header is accepted only from the
  page's own origin (same host as the `Host` header and the scheme the
  browser used; behind a trusted proxy from `X-Forwarded-Proto`) or from a
  `frameAncestors` origin. Without `Origin`, `Sec-Fetch-Site: cross-site`
  is refused. Requests without either (curl) pass on to validation and the
  rate limit.
- Token bucket per client IP: `scoreRateLimit` submissions per minute
  (default 6) → `429` with `Retry-After`. At most 50 000 tracked IPs;
  idle buckets are dropped, so memory stays bounded under address floods.
- The client IP comes from `X-Forwarded-For` **only** when the direct
  peer is in `trustedProxies`; the list is walked from the right, so a
  client cannot spoof its address by sending its own header.

### Security headers

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self';
  worker-src 'self' blob:; manifest-src 'self'; frame-ancestors 'self'; base-uri 'none';
  form-action 'self'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=(),
  gamepad=(self), fullscreen=(self), autoplay=(self), screen-wake-lock=(self)
Cross-Origin-Resource-Policy: same-origin
Cross-Origin-Opener-Policy: same-origin
X-Frame-Options: SAMEORIGIN
Strict-Transport-Security: max-age=31536000      (HTTPS only)
```

- No inline or remote scripts, no `eval`: injected markup cannot run.
- `connect-src 'self'`: even injected code could not send data elsewhere.
- `frame-ancestors` (configurable with `frameAncestors`) stops
  clickjacking. The arcade launcher's gateway rewrites this directive to
  the launcher's origin.
- `'unsafe-inline'` for styles only, needed for dynamic layout; style
  injection cannot run code.

Verify:

```bash
curl -sI http://localhost:8095/ | grep -iE 'content-security|x-content|referrer|permissions|cross-origin|frame'
```

### TLS

- TLS 1.2 minimum, TLS 1.3 preferred by Go; TLS 1.2 limited to ECDHE with
  AES-GCM or ChaCha20-Poly1305. HTTP/2 enabled.
- The certificate is re-read on SIGHUP (`systemctl reload`) without
  dropping connections; a broken new file keeps the old certificate.
- HSTS (1 year) on HTTPS responses; optional HTTP→HTTPS redirect port.
- Keys: `privkey.pem` 0640 `root:robberbarons`, written atomically by the
  scripts. `robberbarons-certs-reload.path` reloads on change.

Verify:

```bash
openssl s_client -connect game.example.com:443 -tls1_1 </dev/null   # must fail
curl -sI https://game.example.com/ | grep -i strict-transport
```

### The in-process sandbox (Linux)

After the listening sockets are open, the data directory exists and the
certificate is loaded, the server confines itself (`internal/sandbox`).
Each layer is best effort: if the kernel or an outer sandbox does not
allow a step, that is logged and the remaining layers are still applied.
Nothing is ever loosened, and nothing can be undone later.

All per-thread settings are applied to **every thread** of the Go runtime
(`syscall.AllThreadsSyscall`, seccomp `TSYNC`). This needs a binary built
without cgo, which `make build` guarantees; a cgo build reports `partial`.

1. **no_new_privs** (`PR_SET_NO_NEW_PRIVS`): no later `execve` can gain
   privileges through setuid bits or file capabilities. Required by
   Landlock and seccomp, so it is set whenever either is on.
2. **Capabilities**: ambient set cleared, securebits locked
   (`NOROOT`, `NO_SETUID_FIXUP`, `NO_CAP_AMBIENT_RAISE`, `KEEP_CAPS` locked)
   and the bounding set emptied when `CAP_SETPCAP` is held (started as
   root), then effective, permitted and inheritable sets cleared with
   `capset`. Relevant when started as root or with
   `CAP_NET_BIND_SERVICE` for port 80/443: the capability is gone after
   the bind.
3. **Landlock** (Linux ≥ 5.13; ABI detected with
   `LANDLOCK_CREATE_RULESET_VERSION`): every file system access right the
   kernel knows is handled, and only these paths remain:
   - read-write: `dataDir`;
   - read-only: `webDir` (if used), the directories of `tlsCert`/`tlsKey`
     (and of their symlink targets), `acmeWebroot`, `/etc/ssl`, `/etc/pki`,
     `/etc/ca-certificates`, `/usr/share/zoneinfo`, `/etc/localtime`,
     `/etc/mime.types`, `/dev/urandom`, `/dev/null`;
   - nothing else: not `/etc/passwd`, not `/proc`, not the home
     directories, nothing executable.

   With ABI ≥ 4 TCP `bind` and `connect` are handled with no rule, so no
   new port can be bound and no outgoing TCP connection made (the server
   needs neither: its sockets are already open). With ABI ≥ 6 signals and
   abstract UNIX sockets are scoped to the process.
4. **seccomp-BPF** (filter written in Go, installed with
   `seccomp(SECCOMP_SET_MODE_FILTER, SECCOMP_FILTER_FLAG_TSYNC)`):
   - a foreign architecture (e.g. 32-bit calls on x86_64) kills the
     process; x32 calls get `EPERM`;
   - a deny list returns `EPERM` for: `execve`, `execveat`, `ptrace`,
     `process_vm_readv/writev`, `mount`, `umount2`, `pivot_root`,
     `chroot`, `open_tree`, `move_mount`, `fsopen`, `fsconfig`,
     `fsmount`, `fspick`, `mount_setattr`, `unshare`, `setns`,
     `kexec_load`, `kexec_file_load`, `init_module`, `finit_module`,
     `delete_module`, `bpf`, `perf_event_open`, `userfaultfd`,
     `io_uring_*`, `keyctl`, `add_key`, `request_key`, `swapon`,
     `swapoff`, `reboot`, `sethostname`, `setdomainname`, `iopl`,
     `ioperm`, `modify_ldt`, `acct`, `quotactl`, `quotactl_fd`,
     `personality`, `open_by_handle_at`, `name_to_handle_at`,
     `clock_settime`, `clock_adjtime`, `settimeofday`, `adjtimex`,
     `syslog`, `lookup_dcookie`, `kcmp`, `pidfd_getfd`,
     `process_madvise`, `fanotify_init`, `vhangup`, `_sysctl`, `uselib`,
     `ustat`, `sysfs` and the obsolete module calls;
   - `clone` with any `CLONE_NEW*` flag → `EPERM` (no namespaces);
     `clone3` → `ENOSYS` (its flags cannot be inspected; Go falls back to
     `clone`);
   - `socket(..., IPPROTO_MPTCP)` → `EPROTONOSUPPORT`. Landlock's TCP
     rules do not cover MPTCP sockets (and Go uses MPTCP by default for
     listeners), so MPTCP is refused and Go falls back to plain TCP,
     which Landlock does confine. The server's own listeners are plain
     TCP.

   A deny list rather than an allow list: the Go runtime's system call
   set changes between releases, and an allow list that misses one call
   would crash the server at random. The deny list removes the dangerous
   kernel surface; systemd's `SystemCallFilter` adds an allow list from
   the outside.

Syscall numbers are kept in build-tagged tables for x86_64 and aarch64
and checked against the Go `syscall` package by the unit tests. Other
architectures get no_new_privs and the capability drop only.

**Verify** with `-sandbox-check`: opens the ports, applies the sandbox,
probes each layer and exits (status 1 if a layer failed):

```bash
sudo runuser -u robberbarons -- /usr/local/bin/robberbarons \
     -config /etc/robberbarons/config.json -sandbox-check
```

```
no_new_privs  applied     set on all threads
capabilities  applied     effective/permitted/inheritable/ambient cleared on all threads; bounding set empty
landlock      applied     ABI 7 on all threads; read-write: /var/lib/robberbarons; read-only: ...; tcp bind/connect denied; ...
seccomp       applied     x86_64 deny list on all threads (TSYNC): 65 system calls return EPERM, ...

ok   no_new_privs   PR_GET_NO_NEW_PRIVS=1
ok   capabilities   capget effective/permitted/inheritable all zero
ok   landlock-fs    open /: permission denied
ok   landlock-bind  bind 127.0.0.1:47391: permission denied
ok   landlock-conn  connect 127.0.0.1:1: ... permission denied
ok   seccomp        personality(query): operation not permitted
ok   seccomp-mptcp  socket(MPTCP): protocol not supported
```

On a running server:

```bash
grep -E 'NoNewPrivs|Seccomp|Cap(Inh|Prm|Eff|Bnd|Amb)' /proc/$(pidof robberbarons)/status
journalctl -u robberbarons | grep sandbox
```

expects `NoNewPrivs: 1`, `Seccomp: 2`, `Seccomp_filters` ≥ 1 and
`CapEff: 0000000000000000`. `go test ./internal/sandbox/` runs the same
probes in a child process.

Each layer can be switched off for debugging (`-sandbox-seccomp=false`,
`-no-sandbox`); do not do that in production.

### systemd

`deploy/systemd/robberbarons.service` runs the server as the dedicated
user `robberbarons` with:

- `NoNewPrivileges`, empty `CapabilityBoundingSet`/`AmbientCapabilities`,
  `SecureBits=noroot-locked`, `PrivateUsers`;
- `ProtectSystem=strict` (everything read-only), `ProtectHome`,
  `PrivateTmp`, `PrivateDevices`, `DevicePolicy=closed`,
  `ProtectProc=invisible`, `ProcSubset=pid`, `InaccessiblePaths=` for
  `/root`, `/boot`, ..., `NoExecPaths=/` with only the binary executable,
  writable only `/var/lib/robberbarons` (`StateDirectory`, 0700);
- `ProtectKernelTunables/Modules/Logs`, `ProtectControlGroups`,
  `ProtectClock`, `ProtectHostname`, `LockPersonality`,
  `MemoryDenyWriteExecute`, `RestrictRealtime`, `RestrictSUIDSGID`,
  `RemoveIPC`, `PrivateIPC`, `KeyringMode=private`;
- `RestrictNamespaces`, `RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX`,
  `SocketBindDeny=any` + `SocketBindAllow=tcp:8095`, optional
  `IPAddressDeny/Allow`;
- `SystemCallArchitectures=native`,
  `SystemCallFilter=@system-service ~@privileged @resources ...`, with the
  few calls the built-in sandbox needs re-allowed;
- `UMask=0077`, `LimitNOFILE=8192`, `LimitCORE=0`, `TasksMax=256`,
  `MemoryMax=512M`, `CPUQuota=200%`.

Verify:

```bash
systemd-analyze security robberbarons.service     # aim for "OK" / exposure ≈ 1-2
systemd-analyze verify /etc/systemd/system/robberbarons.service
```

### SELinux

`deploy/selinux/` contains a policy module (`robberbarons.te`, `.fc`,
`.if`) with its own domain `robberbarons_t`, entered from
`robberbarons_exec_t`. Types: `robberbarons_etc_t` (configuration, read
only), `robberbarons_cert_t` (`/etc/robberbarons/tls`, read only; certbot
may manage it), `robberbarons_var_lib_t` (scores, read-write),
`robberbarons_port_t` (8095) plus `http_port_t` (80/443). The domain may
not execute anything, connect anywhere or read user files.

```bash
sudo deploy/selinux/build.sh 8095          # build, load, label port and files
semodule -l | grep robberbarons
ps -eZ | grep robberbarons_t
ls -Z /var/lib/robberbarons /etc/robberbarons
sudo ausearch -m AVC -c robberbarons       # denials, if any
```

### AppArmor

`deploy/apparmor/usr.local.bin.robberbarons` confines the binary on
Debian, Ubuntu and SUSE: read-only configuration and certificates,
read-write state, TCP only, no execution of other programs, no ptrace or
mount.

```bash
sudo cp deploy/apparmor/usr.local.bin.robberbarons /etc/apparmor.d/
sudo apparmor_parser -r /etc/apparmor.d/usr.local.bin.robberbarons
sudo aa-status | grep robberbarons
```

### Inside the arcade launcher

The launcher runs every game as a child in its own sandbox (Landlock,
seccomp, rlimits, SELinux/AppArmor sub-domain) and proxies it. The game's
own layers stack on top: Landlock domains and seccomp filters only ever
add restrictions. The launcher passes `-trusted-proxies` for its
loopback gateway and rewrites the CSP `frame-ancestors` to its own origin.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository rather
than a public issue.
