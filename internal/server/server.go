// Package server is the HTTP side of Robber Barons: the static browser
// client, the configuration and score API, security headers and logging.
package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/rom/robberbarons/internal/config"
	"github.com/rom/robberbarons/internal/game"
	"github.com/rom/robberbarons/internal/scores"
)

// MaxLimit is the largest list a score query returns.
const MaxLimit = 100

// Server holds the handlers and their shared state.
type Server struct {
	cfg     *config.Config
	version string
	store   *scores.Store
	log     *slog.Logger
	ips     clientIPResolver
	limiter *rateLimiter
	static  http.Handler
	csp     string
	tls     bool
	now     func() time.Time
}

// New builds the server. client is the browser client file system (the
// embedded web.FS or os.DirFS(webDir)); cache enables in-memory caching of
// its files and should be false for a development webDir.
func New(cfg *config.Config, version string, store *scores.Store, client fs.FS, cache bool, log *slog.Logger) (*Server, error) {
	trusted, err := config.ParsePrefixes(cfg.TrustedProxies)
	if err != nil {
		return nil, err
	}
	if log == nil {
		log = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	s := &Server{
		cfg:     cfg,
		version: version,
		store:   store,
		log:     log,
		ips:     clientIPResolver{trusted: trusted},
		limiter: newRateLimiter(cfg.ScoreRateLimit),
		static:  newStaticHandler(client, cache),
		tls:     cfg.TLS(),
		now:     time.Now,
	}
	s.csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
		"img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; " +
		"connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; " +
		"frame-ancestors " + strings.Join(cfg.FrameAncestors, " ") + "; " +
		"base-uri 'none'; form-action 'self'; object-src 'none'"
	return s, nil
}

// Handler returns the complete handler chain.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.handleHealth)
	mux.HandleFunc("GET /api/config", s.handleConfig)
	mux.HandleFunc("GET /api/scores", s.handleScores)
	mux.HandleFunc("POST /api/scores", s.handleSubmit)
	mux.HandleFunc("/api/scores", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Allow", "GET, HEAD, POST")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
	})
	mux.Handle("/", s.static)
	return s.recoverer(s.logRequests(s.securityHeaders(mux)))
}

// --- middleware ---------------------------------------------------------------

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	sameOriginFrame := len(s.cfg.FrameAncestors) == 1 && s.cfg.FrameAncestors[0] == "'self'"
	denyFrame := len(s.cfg.FrameAncestors) == 1 && s.cfg.FrameAncestors[0] == "'none'"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", s.csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), "+
			"display-capture=(), gamepad=(self), fullscreen=(self), autoplay=(self), screen-wake-lock=(self)")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("X-Permitted-Cross-Domain-Policies", "none")
		switch {
		case sameOriginFrame:
			h.Set("X-Frame-Options", "SAMEORIGIN")
		case denyFrame:
			h.Set("X-Frame-Options", "DENY")
		}
		if s.tls {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
	bytes  int64
}

func (w *statusWriter) WriteHeader(code int) {
	if w.status == 0 {
		w.status = code
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	n, err := w.ResponseWriter.Write(b)
	w.bytes += int64(n)
	return n, err
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (s *Server) logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w}
		next.ServeHTTP(sw, r)
		if sw.status == 0 {
			sw.status = http.StatusOK
		}
		level := slog.LevelInfo
		if r.URL.Path == "/healthz" {
			level = slog.LevelDebug // the arcade launcher polls it
		}
		s.log.Log(r.Context(), level, "request",
			"method", r.Method,
			"path", truncate(r.URL.Path, 200),
			"status", sw.status,
			"bytes", sw.bytes,
			"duration", time.Since(start).Round(time.Microsecond).String(),
			"ip", s.ips.ClientIP(r))
	})
}

func (s *Server) recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				s.log.Error("panic in handler", "path", r.URL.Path, "panic", fmt.Sprint(v))
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}

// --- handlers --------------------------------------------------------------------

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = io.WriteString(w, "ok")
}

// ClientConfig is the answer of GET /api/config.
type ClientConfig struct {
	Version           string   `json:"version"`
	DefaultLanguage   string   `json:"defaultLanguage"`
	DefaultDifficulty string   `json:"defaultDifficulty"`
	DefaultView       string   `json:"defaultView"`
	DemoIdleSeconds   int      `json:"demoIdleSeconds"`
	Languages         []string `json:"languages"`
	Difficulties      []string `json:"difficulties"`
	Views             []string `json:"views"`
	MaxLevel          int      `json:"maxLevel"`
	TopN              int      `json:"topN"`
	MaxNameLength     int      `json:"maxNameLength"`
	MaxGangLength     int      `json:"maxGangLength"`
}

func (s *Server) handleConfig(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, ClientConfig{
		Version:           s.version,
		DefaultLanguage:   s.cfg.DefaultLanguage,
		DefaultDifficulty: s.cfg.DefaultDifficulty,
		DefaultView:       s.cfg.DefaultView,
		DemoIdleSeconds:   s.cfg.DemoIdleSeconds,
		Languages:         game.Languages,
		Difficulties:      game.Difficulties,
		Views:             game.Views,
		MaxLevel:          game.MaxLevel,
		TopN:              scores.TopN,
		MaxNameLength:     scores.MaxNameLen,
		MaxGangLength:     scores.MaxGangLen,
	})
}

// ScoreList is the answer of GET /api/scores.
type ScoreList struct {
	Difficulty string         `json:"difficulty"`
	Entries    []scores.Entry `json:"entries"`
}

func (s *Server) handleScores(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	d := strings.ToLower(strings.TrimSpace(q.Get("difficulty")))
	if d == "" {
		d = scores.All
	}
	if d != scores.All && !game.ValidDifficulty(d) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unknown difficulty", "field": "difficulty"})
		return
	}
	limit := scores.TopN
	if v := q.Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "limit must be a positive number", "field": "limit"})
			return
		}
		limit = min(n, MaxLimit)
	}
	writeJSON(w, http.StatusOK, ScoreList{Difficulty: d, Entries: s.store.Top(d, limit)})
}

// SubmitResult is the answer of POST /api/scores.
type SubmitResult struct {
	Accepted   bool           `json:"accepted"`
	Rank       int            `json:"rank"`
	Difficulty string         `json:"difficulty"`
	Entries    []scores.Entry `json:"entries"`
}

type apiError struct {
	Accepted bool   `json:"accepted"`
	Error    string `json:"error"`
	Field    string `json:"field,omitempty"`
}

func (s *Server) handleSubmit(w http.ResponseWriter, r *http.Request) {
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mt != "application/json" {
		writeJSON(w, http.StatusUnsupportedMediaType, apiError{Error: "Content-Type must be application/json"})
		return
	}
	if !s.originAllowed(r) {
		writeJSON(w, http.StatusForbidden, apiError{Error: "cross-origin submission refused"})
		return
	}
	ip := s.ips.ClientIP(r)
	if ok, wait := s.limiter.Allow(ip, s.now()); !ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		writeJSON(w, http.StatusTooManyRequests, apiError{Error: "too many submissions, slow down partner"})
		return
	}
	var sub scores.Submission
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, s.cfg.MaxBodyBytes))
	if err := dec.Decode(&sub); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			writeJSON(w, http.StatusRequestEntityTooLarge, apiError{Error: "request body too large"})
			return
		}
		writeJSON(w, http.StatusBadRequest, apiError{Error: "invalid JSON: " + truncate(err.Error(), 120)})
		return
	}
	if _, err := dec.Token(); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, apiError{Error: "invalid JSON: trailing data"})
		return
	}
	sub.Difficulty = strings.ToLower(strings.TrimSpace(sub.Difficulty))
	rank, top, err := s.store.Submit(sub)
	if err != nil {
		var ve *scores.ValidationError
		if errors.As(err, &ve) {
			s.log.Info("score refused", "ip", ip, "field", ve.Field, "reason", ve.Msg)
			writeJSON(w, http.StatusBadRequest, apiError{Error: ve.Msg, Field: ve.Field})
			return
		}
		s.log.Error("storing score failed", "error", err)
		writeJSON(w, http.StatusInternalServerError, apiError{Error: "could not store the score"})
		return
	}
	s.log.Info("score stored", "ip", ip, "name", scores.CleanText(sub.Name), "score", sub.Score,
		"level", sub.Level, "difficulty", sub.Difficulty, "rank", rank)
	writeJSON(w, http.StatusOK, SubmitResult{Accepted: true, Rank: rank, Difficulty: sub.Difficulty, Entries: top})
}

// originAllowed accepts requests without Origin (non-browser clients, which
// are rate limited and validated like everyone else), from the page's own
// origin and from the configured frame ancestors.
func (s *Server) originAllowed(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return r.Header.Get("Sec-Fetch-Site") != "cross-site"
	}
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return false
	}
	if strings.EqualFold(u.Host, r.Host) && u.Scheme == s.requestScheme(r) {
		return true
	}
	for _, a := range s.cfg.FrameAncestors {
		if matchOrigin(a, u) {
			return true
		}
	}
	return false
}

// requestScheme is the scheme the browser used: https for TLS, or what a
// trusted reverse proxy (such as the arcade gateway) reports.
func (s *Server) requestScheme(r *http.Request) string {
	if r.TLS != nil {
		return "https"
	}
	if s.ips.fromTrustedProxy(r) {
		if p := strings.ToLower(strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0])); p == "https" || p == "http" {
			return p
		}
	}
	return "http"
}

// matchOrigin compares an origin with a CSP source expression such as
// https://arcade.example.com, http://*.lan:8080 or http://localhost:*.
func matchOrigin(source string, u *url.URL) bool {
	scheme, rest, ok := strings.Cut(source, "://")
	if !ok || !strings.EqualFold(scheme, u.Scheme) {
		return false
	}
	hostPat, portPat := rest, ""
	if i := strings.LastIndexByte(rest, ':'); i >= 0 {
		hostPat, portPat = rest[:i], rest[i+1:]
	}
	hostPat = strings.ToLower(hostPat)
	host := strings.ToLower(u.Hostname())
	if suffix, ok := strings.CutPrefix(hostPat, "*."); ok {
		if !strings.HasSuffix(host, "."+suffix) {
			return false
		}
	} else if host != hostPat {
		return false
	}
	if portPat == "*" {
		return true
	}
	if portPat == "" {
		portPat = defaultPort(u.Scheme)
	}
	port := u.Port()
	if port == "" {
		port = defaultPort(u.Scheme)
	}
	return port == portPat
}

func defaultPort(scheme string) string {
	if scheme == "https" {
		return "443"
	}
	return "80"
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	_ = enc.Encode(v)
}

// --- HTTPS redirect -------------------------------------------------------------------

// RedirectHandler answers plain HTTP: ACME http-01 challenges from
// acmeWebroot (if set), /healthz, and a permanent redirect to HTTPS on
// httpsPort for everything else.
func RedirectHandler(httpsPort int, acmeWebroot fs.FS) http.Handler {
	mux := http.NewServeMux()
	if acmeWebroot != nil {
		mux.Handle("GET /.well-known/acme-challenge/", http.StripPrefix("/.well-known/acme-challenge/",
			http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				name := r.URL.Path
				if name == "" || strings.ContainsAny(name, "/\\") || strings.HasPrefix(name, ".") {
					http.NotFound(w, r)
					return
				}
				data, err := fs.ReadFile(acmeWebroot, ".well-known/acme-challenge/"+name)
				if err != nil {
					http.NotFound(w, r)
					return
				}
				w.Header().Set("Content-Type", "text/plain")
				_, _ = w.Write(data)
			})))
	}
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "ok") })
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if host == "" || strings.ContainsAny(host, "/\\@ ") {
			http.Error(w, "bad host", http.StatusBadRequest)
			return
		}
		if a, err := netip.ParseAddr(host); err == nil && a.Is6() {
			host = "[" + host + "]"
		}
		target := "https://" + host
		if httpsPort != 443 {
			target += ":" + strconv.Itoa(httpsPort)
		}
		target += r.URL.RequestURI()
		http.Redirect(w, r, target, http.StatusMovedPermanently)
	})
	return mux
}
