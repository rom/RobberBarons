// Command robberbarons serves the Robber Barons browser game: the static
// client, the configuration and the hall of fame (top 10 per difficulty).
//
// It runs standalone or as a game of the arcade launcher
// (https://github.com/rom/arcadelauncher), which starts it as
//
//	robberbarons -listen 127.0.0.1 -port N -data-dir DIR -trusted-proxies 127.0.0.1/32,::1/128
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"sync"
	"syscall"
	"time"

	"github.com/rom/robberbarons/internal/config"
	"github.com/rom/robberbarons/internal/sandbox"
	"github.com/rom/robberbarons/internal/scores"
	"github.com/rom/robberbarons/internal/server"
	"github.com/rom/robberbarons/web"
)

// version is set at build time with -ldflags "-X main.version=...".
var version = "dev"

func main() {
	os.Exit(run())
}

func run() int {
	cfg, opts, err := config.Load(os.Args[1:], os.LookupEnv, os.Stderr, version)
	if errors.Is(err, flag.ErrHelp) {
		return 0
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "robberbarons:", err)
		return 2
	}
	if opts.Version {
		fmt.Printf("robberbarons %s (%s, %s/%s)\n", version, runtime.Version(), runtime.GOOS, runtime.GOARCH)
		return 0
	}
	if opts.PrintConfig {
		os.Stdout.Write(cfg.JSON())
		return 0
	}
	if opts.CheckConfig {
		fmt.Println("configuration OK")
		return 0
	}
	log := newLogger(cfg)
	if err := serve(cfg, opts, log); err != nil {
		log.Error("fatal", "error", err)
		return 1
	}
	return 0
}

func newLogger(cfg *config.Config) *slog.Logger {
	var level slog.Level
	_ = level.UnmarshalText([]byte(cfg.LogLevel))
	ho := &slog.HandlerOptions{Level: level}
	if cfg.LogFormat == "json" {
		return slog.New(slog.NewJSONHandler(os.Stderr, ho))
	}
	return slog.New(slog.NewTextHandler(os.Stderr, ho))
}

func serve(cfg *config.Config, opts config.Options, log *slog.Logger) error {
	if err := os.MkdirAll(cfg.DataDir, 0o700); err != nil {
		return fmt.Errorf("data directory: %w", err)
	}
	store, err := scores.Open(cfg.DataDir, cfg.MaxScoresPerDifficulty, log)
	if err != nil {
		return err
	}

	var client fs.FS = web.FS
	cache := true
	if cfg.WebDir != "" {
		if st, err := os.Stat(filepath.Join(cfg.WebDir, "index.html")); err != nil || !st.Mode().IsRegular() {
			return fmt.Errorf("webDir %s has no index.html", cfg.WebDir)
		}
		client = os.DirFS(cfg.WebDir)
		cache = false
	}
	srv, err := server.New(cfg, version, store, client, cache, log)
	if err != nil {
		return err
	}

	var certs *server.CertReloader
	if cfg.TLS() {
		if certs, err = server.NewCertReloader(cfg.TLSCert, cfg.TLSKey); err != nil {
			return err
		}
	}

	// Warm up lazily loaded system files before Landlock hides them.
	_ = mime.TypeByExtension(".html")
	_ = time.Now().Local().String()

	lc := net.ListenConfig{}
	lc.SetMultipathTCP(false) // plain TCP: what Landlock, SELinux and firewalls expect
	addr := net.JoinHostPort(cfg.Listen, strconv.Itoa(cfg.Port))
	ln, err := lc.Listen(context.Background(), "tcp", addr)
	if err != nil {
		return fmt.Errorf("listen %s: %w", addr, err)
	}
	var redirectLn net.Listener
	if cfg.RedirectHTTPPort > 0 {
		raddr := net.JoinHostPort(cfg.Listen, strconv.Itoa(cfg.RedirectHTTPPort))
		if redirectLn, err = lc.Listen(context.Background(), "tcp", raddr); err != nil {
			ln.Close()
			return fmt.Errorf("listen %s: %w", raddr, err)
		}
	}

	rep := sandbox.Apply(sandboxOptions(cfg))
	for _, l := range rep.Layers {
		lvl := slog.LevelInfo
		if l.Status == sandbox.Failed || l.Status == sandbox.Partial {
			lvl = slog.LevelWarn
		}
		log.Log(context.Background(), lvl, "sandbox", "layer", l.Name, "status", string(l.Status), "detail", l.Detail)
	}
	if opts.SandboxCheck {
		ln.Close()
		if redirectLn != nil {
			redirectLn.Close()
		}
		return sandboxCheck(rep)
	}

	httpSrv := &http.Server{
		Handler:           srv.Handler(),
		ReadTimeout:       cfg.ReadTimeout.Duration,
		ReadHeaderTimeout: min(cfg.ReadTimeout.Duration, 10*time.Second),
		WriteTimeout:      cfg.WriteTimeout.Duration,
		IdleTimeout:       cfg.IdleTimeout.Duration,
		MaxHeaderBytes:    32 << 10,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelDebug),
	}
	scheme := "http"
	errc := make(chan error, 2)
	if certs != nil {
		httpSrv.TLSConfig = certs.TLSConfig()
		scheme = "https"
		go func() { errc <- httpSrv.ServeTLS(ln, "", "") }()
	} else {
		go func() { errc <- httpSrv.Serve(ln) }()
	}
	servers := []*http.Server{httpSrv}
	if redirectLn != nil {
		var acme fs.FS
		if cfg.ACMEWebroot != "" {
			acme = os.DirFS(cfg.ACMEWebroot)
		}
		rs := &http.Server{
			Handler:           server.RedirectHandler(cfg.Port, acme),
			ReadHeaderTimeout: 10 * time.Second,
			ReadTimeout:       cfg.ReadTimeout.Duration,
			WriteTimeout:      cfg.WriteTimeout.Duration,
			IdleTimeout:       cfg.IdleTimeout.Duration,
			ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelDebug),
		}
		servers = append(servers, rs)
		go func() { errc <- rs.Serve(redirectLn) }()
		log.Info("redirecting HTTP to HTTPS", "addr", redirectLn.Addr().String())
	}
	log.Info("Robber Barons is open for business", "version", version, "url", scheme+"://"+ln.Addr().String()+"/",
		"dataDir", cfg.DataDir, "embeddedClient", cache)

	sigs := make(chan os.Signal, 4)
	signal.Notify(sigs, syscall.SIGINT, syscall.SIGTERM, syscall.SIGHUP)
	defer signal.Stop(sigs)
	for {
		select {
		case err := <-errc:
			if errors.Is(err, http.ErrServerClosed) {
				return nil
			}
			return err
		case sig := <-sigs:
			if sig == syscall.SIGHUP {
				if certs == nil {
					log.Info("SIGHUP: nothing to reload (no TLS)")
					continue
				}
				if err := certs.Reload(); err != nil {
					log.Error("SIGHUP: certificate reload failed, keeping the old one", "error", err)
				} else {
					log.Info("SIGHUP: TLS certificate reloaded")
				}
				continue
			}
			log.Info("shutting down", "signal", sig.String())
			ctx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout.Duration)
			var wg sync.WaitGroup
			for _, s := range servers {
				wg.Add(1)
				go func(s *http.Server) {
					defer wg.Done()
					if err := s.Shutdown(ctx); err != nil {
						log.Warn("shutdown", "error", err)
					}
				}(s)
			}
			wg.Wait()
			cancel()
			return nil
		}
	}
}

// sandboxOptions lists what the confined process may still touch.
func sandboxOptions(cfg *config.Config) sandbox.Options {
	o := sandbox.Options{
		NoNewPrivs:       cfg.Sandbox.NoNewPrivs,
		DropCapabilities: cfg.Sandbox.DropCapabilities,
		Landlock:         cfg.Sandbox.Landlock,
		Seccomp:          cfg.Sandbox.Seccomp,
		ReadWrite:        []string{cfg.DataDir},
		ReadOnly:         sandbox.SystemReadOnlyPaths(),
	}
	if cfg.WebDir != "" {
		o.ReadOnly = append(o.ReadOnly, cfg.WebDir)
	}
	if cfg.ACMEWebroot != "" {
		o.ReadOnly = append(o.ReadOnly, cfg.ACMEWebroot)
	}
	// Certificates are re-read on SIGHUP. Allow their directories and,
	// for symlinks (Let's Encrypt live/ -> archive/), the targets' ones.
	for _, f := range []string{cfg.TLSCert, cfg.TLSKey} {
		if f == "" {
			continue
		}
		o.ReadOnly = append(o.ReadOnly, filepath.Dir(f))
		if real, err := filepath.EvalSymlinks(f); err == nil {
			o.ReadOnly = append(o.ReadOnly, filepath.Dir(real))
		}
	}
	return o
}

func sandboxCheck(rep sandbox.Report) error {
	probes := sandbox.Verify(rep, "/")
	fmt.Printf("Robber Barons %s sandbox check (%s/%s)\n\n", version, runtime.GOOS, runtime.GOARCH)
	fmt.Print(rep.String())
	fmt.Println()
	failed := 0
	for _, p := range probes {
		mark := "ok  "
		if !p.OK {
			mark = "FAIL"
			failed++
		}
		fmt.Printf("%s %-14s %s\n", mark, p.Name, p.Detail)
	}
	for _, l := range rep.Layers {
		if l.Status == sandbox.Failed {
			failed++
		}
	}
	if failed > 0 {
		return fmt.Errorf("sandbox check: %d problem(s)", failed)
	}
	fmt.Println("\nsandbox check passed")
	return nil
}
