# Robber Barons HTTP API

The game server is small: it serves the browser client, tells the client
its defaults and keeps the hall of fame. All API answers are JSON
(`Content-Type: application/json`, `Cache-Control: no-store`). Errors look
like `{"error": "...", "field": "..."}` (`field` only when one input is at
fault); score submissions add `"accepted": false`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET`, `HEAD` | `/healthz` | liveness |
| `GET` | `/api/config` | defaults and lists the client reads at start-up |
| `GET` | `/api/scores` | top list of one or all difficulties |
| `POST` | `/api/scores` | submit a finished round |
| `GET`, `HEAD` | everything else | the static client (`/` is `index.html`) |

Other methods on `/api/scores` answer `405` with an `Allow` header; unknown
`/api/...` paths answer `404` JSON.

## `GET /healthz`

`200 ok` (`text/plain`). Used by the arcade launcher, systemd-style
monitors and load balancers. Logged at `debug` level only.

## `GET /api/config`

```json
{
  "version": "v1.0.0",
  "defaultLanguage": "en",
  "defaultDifficulty": "normal",
  "defaultView": "2d",
  "demoIdleSeconds": 60,
  "languages": ["en", "sv"],
  "difficulties": ["supereasy", "easy", "normal", "hard", "superhard", "insane"],
  "views": ["2d", "3d"],
  "maxLevel": 40,
  "topN": 10,
  "maxNameLength": 16,
  "maxGangLength": 24
}
```

`demoIdleSeconds: 0` means "never start the demo automatically". The
`default*` values apply only to players who have not chosen anything yet;
the client keeps the player's own choices in `localStorage`
(`robberbarons.settings.v1`, field `lang` for the language).

## `GET /api/scores?difficulty=<d|all>&limit=<n>`

| Parameter | Default | Values |
|-----------|---------|--------|
| `difficulty` | `all` | one of the six difficulties, or `all` (merges every difficulty) |
| `limit` | `10` | 1–100 (larger values are capped at 100) |

```json
{
  "difficulty": "hard",
  "entries": [
    {
      "name": "Black Bart",
      "score": 12000,
      "level": 3,
      "difficulty": "hard",
      "xp": 340,
      "gang": "Wild Bunch",
      "duration": 400,
      "date": "2026-12-20T21:33:38Z"
    }
  ]
}
```

Entries are sorted by `score` (highest first); ties go to the earlier
`date`. `date` is RFC 3339 in UTC, `duration` whole seconds. `entries` is
always an array (empty when nobody has played). Invalid parameters answer
`400`.

The arcade launcher reads `/api/scores?difficulty=all&limit=50` with
`"list": "entries"` and shows `difficulty` as the detail column.

## `POST /api/scores`

Send when a round is over (game over, or the megaboss at level 40 is
beaten). The arcade launcher treats this request as "round over".

Request (`Content-Type: application/json`, at most `maxBodyBytes`):

```json
{
  "name": "Black Bart",
  "score": 12000,
  "level": 3,
  "difficulty": "hard",
  "xp": 340,
  "gang": "Wild Bunch",
  "duration": 400
}
```

| Field | Type | Rule |
|-------|------|------|
| `name` | string | required. Cleaned (control, zero-width and bidi characters removed, whitespace collapsed), then 1–16 characters. |
| `score` | integer | `0` ≤ score ≤ `level × 25000 × multiplier`; multipliers: supereasy 0.5, easy 0.75, normal 1, hard 1.5, superhard 2, insane 3 |
| `level` | integer | the level reached, 1–40 |
| `difficulty` | string | one of the six difficulties (case-insensitive) |
| `xp` | integer | ≥ 0 |
| `gang` | string | optional gang name, cleaned like `name`, ≤ 24 characters |
| `duration` | number | seconds played in this run, ≥ `level × 5` |

Unknown fields are ignored. The request is refused before validation when:

- `Content-Type` is not `application/json` → `415`;
- the `Origin` header is present and is neither the page's own origin
  (scheme + host as the browser saw them; behind a trusted proxy the scheme
  comes from `X-Forwarded-Proto`) nor one of the `frameAncestors` origins,
  or there is no `Origin` but `Sec-Fetch-Site: cross-site` → `403`;
- the client IP used up its `scoreRateLimit` submissions per minute →
  `429` with `Retry-After` (seconds);
- the body is larger than `maxBodyBytes` → `413`, or not one JSON object → `400`.

Success (`200`):

```json
{
  "accepted": true,
  "rank": 1,
  "difficulty": "hard",
  "entries": [ { "name": "Black Bart", "score": 12000, "level": 3, "difficulty": "hard",
                 "xp": 340, "gang": "Wild Bunch", "duration": 400, "date": "2026-12-20T21:33:38Z" } ]
}
```

- `rank` is the 1-based place in the top 10 of that difficulty, or `0` when
  the score did not make the top 10. It is still stored as long as it fits
  into the `maxScoresPerDifficulty` best entries.
- `entries` is the new top 10 of that difficulty, ready to show.

Validation failure (`400`):

```json
{ "accepted": false, "error": "a round reaching level 40 takes at least 200 seconds", "field": "duration" }
```

`field` is one of `name`, `gang`, `difficulty`, `level`, `score`, `xp`,
`duration`.

## Static files

| Files | `Cache-Control` |
|-------|-----------------|
| `index.html`, `*.html`, `manifest.webmanifest`, `sw.js` | `no-cache` (always revalidated) |
| everything else | `public, max-age=3600` |

Every file has a strong `ETag` (content hash), so revalidation answers
`304`. Text assets larger than 1 KiB are served gzip-compressed to clients
that accept it (`Vary: Accept-Encoding`). MIME types come from a built-in
table: `.js`/`.mjs` → `text/javascript`, `.webmanifest` →
`application/manifest+json`, `.svg`, `.webp`, `.avif`, `.png`, `.jpg`,
`.woff2`, `.mp3`, `.ogg`, `.opus`, `.wav`, `.m4a`, `.glb`, `.wasm`, ...
Paths containing a dot-file segment, directories and missing files answer
`404`; there are no directory listings.

## Response headers

Every response carries:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:;
  connect-src 'self'; worker-src 'self' blob:; manifest-src 'self';
  frame-ancestors <frameAncestors>; base-uri 'none'; form-action 'self'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(),
  display-capture=(), gamepad=(self), fullscreen=(self), autoplay=(self), screen-wake-lock=(self)
Cross-Origin-Resource-Policy: same-origin
Cross-Origin-Opener-Policy: same-origin
X-Permitted-Cross-Domain-Policies: none
X-Frame-Options: SAMEORIGIN        (only when frameAncestors is exactly 'self'; DENY for 'none')
Strict-Transport-Security: max-age=31536000   (only when serving TLS)
```

Consequences for the client: no inline `<script>`, no `eval`/`new
Function`, no external CDNs (vendor files are served from `/vendor/`),
audio and images may be generated as `blob:`/`data:` URLs, Web Workers
must come from the same origin or `blob:`.

## HTTP → HTTPS redirect port

With `redirectHTTPPort` set, that port answers `/healthz`, serves
`/.well-known/acme-challenge/<token>` from `acmeWebroot` (if set) and
redirects everything else with `301` to `https://<host>:<port>/<path>`.
