package server

import (
	"compress/gzip"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/rom/robberbarons/internal/config"
	"github.com/rom/robberbarons/internal/scores"
)

var bigJS = strings.Repeat("console.log('yee-haw');\n", 200)

func clientFS() fstest.MapFS {
	return fstest.MapFS{
		"index.html":           {Data: []byte("<!doctype html><title>Robber Barons</title>")},
		"js/main.js":           {Data: []byte(bigJS)},
		"js/mod.mjs":           {Data: []byte("export {}")},
		"css/game.css":         {Data: []byte("body{}")},
		"manifest.webmanifest": {Data: []byte("{}")},
		"favicon.svg":          {Data: []byte("<svg/>")},
		"img/hat.webp":         {Data: []byte("RIFF")},
		"fonts/w.woff2":        {Data: []byte("wOF2")},
		".secret":              {Data: []byte("nope")},
		"js/.hidden.js":        {Data: []byte("nope")},
	}
}

func newTestServer(t *testing.T, mutate func(*config.Config)) (*Server, http.Handler, *scores.Store) {
	t.Helper()
	cfg := config.Default()
	cfg.DataDir = t.TempDir()
	if mutate != nil {
		mutate(cfg)
	}
	if err := cfg.Validate(); err != nil {
		t.Fatal(err)
	}
	st, err := scores.Open(cfg.DataDir, cfg.MaxScoresPerDifficulty, nil)
	if err != nil {
		t.Fatal(err)
	}
	s, err := New(cfg, "1.0.0-test", st, clientFS(), true, nil)
	if err != nil {
		t.Fatal(err)
	}
	return s, s.Handler(), st
}

func do(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestHealthz(t *testing.T) {
	_, h, _ := newTestServer(t, nil)
	w := do(h, httptest.NewRequest("GET", "/healthz", nil))
	if w.Code != 200 || w.Body.String() != "ok" {
		t.Fatalf("%d %q", w.Code, w.Body.String())
	}
	if w.Header().Get("Content-Security-Policy") == "" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Error("security headers missing")
	}
}

func TestSecurityHeaders(t *testing.T) {
	_, h, _ := newTestServer(t, func(c *config.Config) {
		c.FrameAncestors = []string{"'self'", "https://arcade.example.com"}
	})
	w := do(h, httptest.NewRequest("GET", "/", nil))
	csp := w.Header().Get("Content-Security-Policy")
	for _, want := range []string{"default-src 'self'", "script-src 'self';", "frame-ancestors 'self' https://arcade.example.com;", "object-src 'none'", "base-uri 'none'"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP lacks %q: %s", want, csp)
		}
	}
	for k, v := range map[string]string{
		"Referrer-Policy":              "no-referrer",
		"Cross-Origin-Resource-Policy": "same-origin",
	} {
		if w.Header().Get(k) != v {
			t.Errorf("%s = %q", k, w.Header().Get(k))
		}
	}
	pp := w.Header().Get("Permissions-Policy")
	if !strings.Contains(pp, "camera=()") || !strings.Contains(pp, "gamepad=(self)") || !strings.Contains(pp, "fullscreen=(self)") {
		t.Errorf("Permissions-Policy %q", pp)
	}
	if w.Header().Get("Strict-Transport-Security") != "" {
		t.Error("HSTS without TLS")
	}
	if w.Header().Get("X-Frame-Options") != "" {
		t.Error("X-Frame-Options would block the configured ancestors")
	}
}

func TestConfigEndpoint(t *testing.T) {
	_, h, _ := newTestServer(t, func(c *config.Config) { c.DefaultLanguage = "sv"; c.DemoIdleSeconds = 0 })
	w := do(h, httptest.NewRequest("GET", "/api/config", nil))
	var cc ClientConfig
	if err := json.Unmarshal(w.Body.Bytes(), &cc); err != nil {
		t.Fatal(err)
	}
	if cc.Version != "1.0.0-test" || cc.DefaultLanguage != "sv" || cc.DemoIdleSeconds != 0 ||
		len(cc.Difficulties) != 6 || cc.Languages[1] != "sv" || cc.MaxLevel != 40 || cc.DefaultView != "2d" {
		t.Errorf("%+v", cc)
	}
	if !strings.HasPrefix(w.Header().Get("Content-Type"), "application/json") {
		t.Error(w.Header().Get("Content-Type"))
	}
}

func TestStatic(t *testing.T) {
	_, h, _ := newTestServer(t, nil)
	cases := []struct {
		path, ctype, cache string
		code               int
	}{
		{"/", "text/html; charset=utf-8", "no-cache", 200},
		{"/index.html", "text/html; charset=utf-8", "no-cache", 200},
		{"/js/main.js", "text/javascript; charset=utf-8", "public, max-age=3600", 200},
		{"/js/mod.mjs", "text/javascript; charset=utf-8", "public, max-age=3600", 200},
		{"/css/game.css", "text/css; charset=utf-8", "public, max-age=3600", 200},
		{"/manifest.webmanifest", "application/manifest+json", "no-cache", 200},
		{"/favicon.svg", "image/svg+xml", "public, max-age=3600", 200},
		{"/img/hat.webp", "image/webp", "public, max-age=3600", 200},
		{"/fonts/w.woff2", "font/woff2", "public, max-age=3600", 200},
		{"/js/", "", "", 404},
		{"/js", "", "", 404},
		{"/nope.js", "", "", 404},
		{"/.secret", "", "", 404},
		{"/js/.hidden.js", "", "", 404},
		{"/../index.html", "", "", 301},
		{"/api/unknown", "application/json", "no-store", 404},
	}
	for _, c := range cases {
		w := do(h, httptest.NewRequest("GET", c.path, nil))
		// Go 1.27 redirects a path like /../ with 307 instead of 301.
		if w.Code != c.code && !(c.code == 301 && w.Code == 307) {
			t.Errorf("%s: code %d", c.path, w.Code)
			continue
		}
		if c.code == 200 || c.ctype != "" {
			if got := w.Header().Get("Content-Type"); got != c.ctype {
				t.Errorf("%s: type %q", c.path, got)
			}
			if got := w.Header().Get("Cache-Control"); got != c.cache {
				t.Errorf("%s: cache %q", c.path, got)
			}
		}
	}
	w := do(h, httptest.NewRequest("POST", "/index.html", nil))
	if w.Code != 405 {
		t.Errorf("POST static: %d", w.Code)
	}
}

func TestStaticGzipAndETag(t *testing.T) {
	_, h, _ := newTestServer(t, nil)
	r := httptest.NewRequest("GET", "/js/main.js", nil)
	r.Header.Set("Accept-Encoding", "br, gzip")
	w := do(h, r)
	if w.Header().Get("Content-Encoding") != "gzip" {
		t.Fatal("not compressed")
	}
	zr, err := gzip.NewReader(w.Body)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(zr)
	if string(body) != bigJS {
		t.Error("gzip body differs")
	}
	etag := w.Header().Get("ETag")
	r = httptest.NewRequest("GET", "/js/main.js", nil)
	r.Header.Set("Accept-Encoding", "gzip")
	r.Header.Set("If-None-Match", etag)
	if w := do(h, r); w.Code != 304 {
		t.Errorf("revalidation: %d", w.Code)
	}
	r = httptest.NewRequest("GET", "/js/main.js", nil)
	r.Header.Set("Accept-Encoding", "gzip;q=0")
	if w := do(h, r); w.Header().Get("Content-Encoding") != "" || w.Body.String() != bigJS {
		t.Error("q=0 ignored")
	}
}

func postScore(h http.Handler, body string, mod func(*http.Request)) *httptest.ResponseRecorder {
	r := httptest.NewRequest("POST", "http://game.example:8095/api/scores", strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.RemoteAddr = "192.0.2.10:5555"
	if mod != nil {
		mod(r)
	}
	return do(h, r)
}

const goodScore = `{"name":"Black Bart","score":12000,"level":3,"difficulty":"hard","xp":340,"gang":"Wild Bunch","duration":400}`

func TestSubmitAndQuery(t *testing.T) {
	_, h, _ := newTestServer(t, nil)
	w := postScore(h, goodScore, func(r *http.Request) { r.Header.Set("Origin", "http://game.example:8095") })
	if w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	var res SubmitResult
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if !res.Accepted || res.Rank != 1 || res.Difficulty != "hard" || len(res.Entries) != 1 || res.Entries[0].Gang != "Wild Bunch" {
		t.Fatalf("%+v", res)
	}
	w = postScore(h, `{"name":"Calamity","score":500,"level":1,"difficulty":"easy","xp":5,"duration":60}`, nil)
	if w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}

	w = do(h, httptest.NewRequest("GET", "/api/scores?difficulty=all&limit=50", nil))
	var list map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &list)
	entries := list["entries"].([]any)
	if len(entries) != 2 || list["difficulty"] != "all" {
		t.Fatalf("%s", w.Body)
	}
	first := entries[0].(map[string]any)
	for _, k := range []string{"name", "score", "level", "difficulty", "xp", "gang", "date"} {
		if _, ok := first[k]; !ok {
			t.Errorf("entry lacks %q", k)
		}
	}
	if _, err := time.Parse(time.RFC3339, first["date"].(string)); err != nil {
		t.Errorf("date not RFC3339: %v", first["date"])
	}
	if first["name"] != "Black Bart" {
		t.Errorf("order: %v", first["name"])
	}

	w = do(h, httptest.NewRequest("GET", "/api/scores?difficulty=easy", nil))
	_ = json.Unmarshal(w.Body.Bytes(), &list)
	if n := len(list["entries"].([]any)); n != 1 {
		t.Errorf("easy: %d", n)
	}
	w = do(h, httptest.NewRequest("GET", "/api/scores", nil))
	_ = json.Unmarshal(w.Body.Bytes(), &list)
	if list["difficulty"] != "all" {
		t.Errorf("default difficulty %v", list["difficulty"])
	}
	for _, bad := range []string{"/api/scores?difficulty=medium", "/api/scores?limit=0", "/api/scores?limit=x"} {
		if w := do(h, httptest.NewRequest("GET", bad, nil)); w.Code != 400 {
			t.Errorf("%s: %d", bad, w.Code)
		}
	}
	if w := do(h, httptest.NewRequest("GET", "/api/scores?limit=1000", nil)); w.Code != 200 {
		t.Errorf("big limit: %d", w.Code)
	}
	if w := do(h, httptest.NewRequest("DELETE", "/api/scores", nil)); w.Code != 405 {
		t.Errorf("DELETE: %d", w.Code)
	}
}

func TestSubmitRejections(t *testing.T) {
	_, h, _ := newTestServer(t, func(c *config.Config) {
		c.ScoreRateLimit = 1000
		c.FrameAncestors = []string{"'self'", "https://*.arcade.example"}
	})
	cases := []struct {
		name string
		body string
		mod  func(*http.Request)
		code int
	}{
		{"content type", goodScore, func(r *http.Request) { r.Header.Set("Content-Type", "text/plain") }, 415},
		{"foreign origin", goodScore, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, 403},
		{"wrong scheme", goodScore, func(r *http.Request) { r.Header.Set("Origin", "https://game.example:8095") }, 403},
		{"cross-site no origin", goodScore, func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") }, 403},
		{"null origin", goodScore, func(r *http.Request) { r.Header.Set("Origin", "null") }, 403},
		{"frame ancestor ok", goodScore, func(r *http.Request) { r.Header.Set("Origin", "https://play.arcade.example") }, 200},
		{"bad json", `{"name":`, nil, 400},
		{"trailing", goodScore + `{}`, nil, 400},
		{"too big", `{"name":"` + strings.Repeat("a", 10000) + `"}`, nil, 413},
		{"implausible", `{"name":"x","score":99999999,"level":1,"difficulty":"easy","duration":10}`, nil, 400},
		{"too fast", `{"name":"x","score":1,"level":40,"difficulty":"easy","duration":10}`, nil, 400},
		{"float score", `{"name":"x","score":1.5,"level":1,"difficulty":"easy","duration":10}`, nil, 400},
		{"control name", `{"name":"\u0007\u200b","score":1,"level":1,"difficulty":"easy","duration":10}`, nil, 400},
	}
	for _, c := range cases {
		w := postScore(h, c.body, c.mod)
		if w.Code != c.code {
			t.Errorf("%s: %d %s", c.name, w.Code, w.Body)
		}
		if c.code == 400 && !strings.Contains(w.Body.String(), `"accepted":false`) {
			t.Errorf("%s: body %s", c.name, w.Body)
		}
	}
}

func TestOriginBehindProxy(t *testing.T) {
	_, h, _ := newTestServer(t, func(c *config.Config) { c.TrustedProxies = []string{"127.0.0.1/32"} })
	w := postScore(h, goodScore, func(r *http.Request) {
		r.RemoteAddr = "127.0.0.1:4000"
		r.Header.Set("X-Forwarded-For", "198.51.100.7")
		r.Header.Set("X-Forwarded-Proto", "https")
		r.Header.Set("Origin", "https://game.example:8095")
	})
	if w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	// An untrusted peer cannot claim https.
	w = postScore(h, goodScore, func(r *http.Request) {
		r.Header.Set("X-Forwarded-Proto", "https")
		r.Header.Set("Origin", "https://game.example:8095")
	})
	if w.Code != 403 {
		t.Fatalf("spoofed proto: %d", w.Code)
	}
}

func TestRateLimitPerIP(t *testing.T) {
	_, h, _ := newTestServer(t, func(c *config.Config) { c.ScoreRateLimit = 2; c.TrustedProxies = []string{"10.0.0.1"} })
	for i := 0; i < 2; i++ {
		if w := postScore(h, goodScore, nil); w.Code != 200 {
			t.Fatalf("submit %d: %d", i, w.Code)
		}
	}
	w := postScore(h, goodScore, nil)
	if w.Code != 429 || w.Header().Get("Retry-After") == "" {
		t.Fatalf("third: %d", w.Code)
	}
	// Another client behind the trusted proxy has its own budget.
	w = postScore(h, goodScore, func(r *http.Request) {
		r.RemoteAddr = "10.0.0.1:1"
		r.Header.Set("X-Forwarded-For", "203.0.113.5")
	})
	if w.Code != 200 {
		t.Fatalf("proxied client: %d", w.Code)
	}
}

func TestRateLimiterRefill(t *testing.T) {
	l := newRateLimiter(6)
	now := time.Unix(1000, 0)
	for i := 0; i < 6; i++ {
		if ok, _ := l.Allow("a", now); !ok {
			t.Fatal("burst refused")
		}
	}
	ok, wait := l.Allow("a", now)
	if ok || wait <= 0 || wait > 10*time.Second {
		t.Fatalf("ok %v wait %v", ok, wait)
	}
	if ok, _ := l.Allow("b", now); !ok {
		t.Fatal("other key refused")
	}
	if ok, _ := l.Allow("a", now.Add(10*time.Second)); !ok {
		t.Fatal("no refill")
	}
	if ok, _ := newRateLimiter(0).Allow("a", now); !ok {
		t.Fatal("0 should be unlimited")
	}
}

func TestClientIP(t *testing.T) {
	p, _ := config.ParsePrefixes([]string{"127.0.0.1/32", "::1/128", "10.0.0.0/8"})
	c := clientIPResolver{trusted: p}
	cases := []struct{ remote, xff, want string }{
		{"192.0.2.1:1", "1.2.3.4", "192.0.2.1"},
		{"127.0.0.1:1", "1.2.3.4", "1.2.3.4"},
		{"127.0.0.1:1", "6.6.6.6, 1.2.3.4, 10.1.1.1", "1.2.3.4"},
		{"[::1]:1", "2001:db8::5", "2001:db8::5"},
		{"127.0.0.1:1", "", "127.0.0.1"},
		{"127.0.0.1:1", "garbage", "127.0.0.1"},
		{"[::ffff:127.0.0.1]:1", "1.2.3.4", "1.2.3.4"},
	}
	for _, tc := range cases {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = tc.remote
		if tc.xff != "" {
			r.Header.Set("X-Forwarded-For", tc.xff)
		}
		if got := c.ClientIP(r); got != tc.want {
			t.Errorf("%s %q: got %s want %s", tc.remote, tc.xff, got, tc.want)
		}
	}
}

func TestRedirectHandler(t *testing.T) {
	acme := fstest.MapFS{".well-known/acme-challenge/tok123": {Data: []byte("tok123.key")}}
	h := RedirectHandler(8443, acme)
	w := do(h, httptest.NewRequest("GET", "http://game.example/api/scores?x=1", nil))
	if w.Code != 301 || w.Header().Get("Location") != "https://game.example:8443/api/scores?x=1" {
		t.Errorf("%d %s", w.Code, w.Header().Get("Location"))
	}
	w = do(h, httptest.NewRequest("GET", "http://game.example/.well-known/acme-challenge/tok123", nil))
	if w.Code != 200 || w.Body.String() != "tok123.key" {
		t.Errorf("acme: %d %q", w.Code, w.Body)
	}
	w = do(RedirectHandler(443, nil), httptest.NewRequest("GET", "http://game.example:80/", nil))
	if w.Header().Get("Location") != "https://game.example/" {
		t.Errorf("443: %s", w.Header().Get("Location"))
	}
}

func TestMatchOrigin(t *testing.T) {
	_, h, _ := newTestServer(t, func(c *config.Config) {
		c.FrameAncestors = []string{"http://localhost:*", "https://arcade.example"}
		c.ScoreRateLimit = 100
	})
	for origin, want := range map[string]int{
		"http://localhost:8080":      200,
		"https://arcade.example":     200,
		"https://arcade.example:443": 200,
		"https://arcade.example:444": 403,
		"http://arcade.example":      403,
		"https://evilarcade.example": 403,
	} {
		w := postScore(h, goodScore, func(r *http.Request) { r.Header.Set("Origin", origin) })
		if w.Code != want {
			t.Errorf("%s: %d want %d", origin, w.Code, want)
		}
	}
}

func TestCleanName(t *testing.T) {
	for in, want := range map[string]string{
		"/": "index.html", "/a/b.js": "a/b.js", "/a/../b.js": "b.js", "/a/": "", "/.git/config": "",
		"/a\\b": "", "/a/.env": "",
	} {
		if got := cleanName(in); got != want {
			t.Errorf("cleanName(%q) = %q want %q", in, got, want)
		}
	}
}
