package config

import (
	"bytes"
	"errors"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) func(string) (string, bool) {
	return func(k string) (string, bool) { v, ok := m[k]; return v, ok }
}

func TestDefaults(t *testing.T) {
	cfg, _, err := Load(nil, env(nil), &bytes.Buffer{}, "test")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Listen != "0.0.0.0" || cfg.Port != 8095 || cfg.DataDir != "./data" || cfg.DemoIdleSeconds != 60 ||
		cfg.MaxScoresPerDifficulty != 100 || cfg.ScoreRateLimit != 6 || cfg.DefaultDifficulty != "normal" ||
		cfg.DefaultView != "2d" || cfg.DefaultLanguage != "en" || !cfg.Sandbox.Seccomp || !cfg.Sandbox.Landlock ||
		!cfg.Sandbox.NoNewPrivs || !cfg.Sandbox.DropCapabilities || cfg.FrameAncestors[0] != "'self'" {
		t.Fatalf("unexpected defaults: %s", cfg.JSON())
	}
}

func TestPrecedence(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "c.json")
	if err := os.WriteFile(file, []byte(`{"port": 9001, "dataDir": "/from/file", "logLevel": "debug",
		"readTimeout": 20, "writeTimeout": "45s", "sandbox": {"seccomp": false},
		"defaultLanguage": "sv", "trustedProxies": ["10.0.0.0/8"]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	e := env(map[string]string{
		"ROBBERBARONS_PORT":             "9002",
		"ROBBERBARONS_DATA_DIR":         "/from/env",
		"ROBBERBARONS_SANDBOX_LANDLOCK": "false",
		"ROBBERBARONS_DEFAULT_VIEW":     "3d",
	})
	cfg, opts, err := Load([]string{"-config", file, "-port", "9003", "-default-view", "2d"}, e, &bytes.Buffer{}, "t")
	if err != nil {
		t.Fatal(err)
	}
	if opts.ConfigPath != file {
		t.Errorf("config path %q", opts.ConfigPath)
	}
	if cfg.Port != 9003 {
		t.Errorf("flag should win: port %d", cfg.Port)
	}
	if cfg.DataDir != "/from/env" {
		t.Errorf("env should beat file: %s", cfg.DataDir)
	}
	if cfg.LogLevel != "debug" || cfg.DefaultLanguage != "sv" {
		t.Errorf("file values lost: %s %s", cfg.LogLevel, cfg.DefaultLanguage)
	}
	if cfg.DefaultView != "2d" {
		t.Errorf("flag should beat env: %s", cfg.DefaultView)
	}
	if cfg.ReadTimeout.Duration != 20*time.Second || cfg.WriteTimeout.Duration != 45*time.Second {
		t.Errorf("durations: %v %v", cfg.ReadTimeout, cfg.WriteTimeout)
	}
	if cfg.Sandbox.Seccomp || cfg.Sandbox.Landlock || !cfg.Sandbox.NoNewPrivs {
		t.Errorf("sandbox: %+v", cfg.Sandbox)
	}
	if len(cfg.TrustedProxies) != 1 || cfg.TrustedProxies[0] != "10.0.0.0/8" {
		t.Errorf("proxies: %v", cfg.TrustedProxies)
	}
}

func TestConfigFromEnvPath(t *testing.T) {
	file := filepath.Join(t.TempDir(), "c.json")
	_ = os.WriteFile(file, []byte(`{"port": 7000}`), 0o600)
	cfg, _, err := Load(nil, env(map[string]string{"ROBBERBARONS_CONFIG": file}), &bytes.Buffer{}, "t")
	if err != nil || cfg.Port != 7000 {
		t.Fatalf("cfg %v err %v", cfg, err)
	}
}

func TestUnknownKeyRejected(t *testing.T) {
	file := filepath.Join(t.TempDir(), "c.json")
	_ = os.WriteFile(file, []byte(`{"prot": 7000}`), 0o600)
	if _, _, err := Load([]string{"-config", file}, env(nil), &bytes.Buffer{}, "t"); err == nil {
		t.Fatal("typo in key accepted")
	}
}

func TestListFlagAndNoSandbox(t *testing.T) {
	cfg, _, err := Load([]string{"-trusted-proxies", "127.0.0.1/32,::1/128", "-no-sandbox"}, env(nil), &bytes.Buffer{}, "t")
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.TrustedProxies) != 2 || cfg.TrustedProxies[1] != "::1/128" {
		t.Errorf("proxies %v", cfg.TrustedProxies)
	}
	if cfg.Sandbox != (Sandbox{}) {
		t.Errorf("no-sandbox ignored: %+v", cfg.Sandbox)
	}
}

func TestInvalid(t *testing.T) {
	cases := [][]string{
		{"-port", "0"},
		{"-port", "abc"},
		{"-default-difficulty", "medium"},
		{"-default-language", "de"},
		{"-default-view", "4d"},
		{"-tls-cert", "x.pem"},
		{"-trusted-proxies", "not-an-ip"},
		{"-frame-ancestors", "https://ok.example; script-src *"},
		{"-frame-ancestors", "'none',https://a.example"},
		{"-log-format", "xml"},
		{"-read-timeout", "forever"},
		{"-redirect-http-port", "80"},
		{"-sandbox-seccomp", "maybe"},
		{"extra"},
	}
	for _, c := range cases {
		if _, _, err := Load(c, env(nil), &bytes.Buffer{}, "t"); err == nil {
			t.Errorf("%v accepted", c)
		}
	}
	if _, _, err := Load(nil, env(map[string]string{"ROBBERBARONS_PORT": "x"}), &bytes.Buffer{}, "t"); err == nil {
		t.Error("bad env accepted")
	}
}

func TestFrameAncestorsValid(t *testing.T) {
	cfg, _, err := Load([]string{"-frame-ancestors", "self,https://arcade.example.com,http://*.lan:8080,http://localhost:*"}, env(nil), &bytes.Buffer{}, "t")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.FrameAncestors[0] != "'self'" || len(cfg.FrameAncestors) != 4 {
		t.Errorf("%v", cfg.FrameAncestors)
	}
}

func TestHelp(t *testing.T) {
	var buf bytes.Buffer
	_, _, err := Load([]string{"-h"}, env(nil), &buf, "1.2.3")
	if !errors.Is(err, flag.ErrHelp) {
		t.Fatalf("err %v", err)
	}
	for _, want := range []string{"1.2.3", "-data-dir", "ROBBERBARONS_DATA_DIR", "-sandbox-check", "-print-config"} {
		if !strings.Contains(buf.String(), want) {
			t.Errorf("help lacks %q", want)
		}
	}
}

func TestEnvName(t *testing.T) {
	for k, want := range map[string]string{
		"dataDir":                  "ROBBERBARONS_DATA_DIR",
		"redirectHTTPPort":         "ROBBERBARONS_REDIRECT_HTTP_PORT",
		"tlsCert":                  "ROBBERBARONS_TLS_CERT",
		"acmeWebroot":              "ROBBERBARONS_ACME_WEBROOT",
		"sandbox.noNewPrivs":       "ROBBERBARONS_SANDBOX_NO_NEW_PRIVS",
		"sandbox.dropCapabilities": "ROBBERBARONS_SANDBOX_DROP_CAPABILITIES",
		"maxScoresPerDifficulty":   "ROBBERBARONS_MAX_SCORES_PER_DIFFICULTY",
		"port":                     "ROBBERBARONS_PORT",
	} {
		if got := EnvName(k); got != want {
			t.Errorf("EnvName(%q) = %q, want %q", k, got, want)
		}
	}
}

func TestPrintConfigRoundTrip(t *testing.T) {
	cfg := Default()
	file := filepath.Join(t.TempDir(), "c.json")
	_ = os.WriteFile(file, cfg.JSON(), 0o600)
	got, _, err := Load([]string{"-config", file}, env(nil), &bytes.Buffer{}, "t")
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got.JSON(), cfg.JSON()) {
		t.Errorf("round trip differs:\n%s\n%s", got.JSON(), cfg.JSON())
	}
}
