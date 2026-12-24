// Package config loads the Robber Barons server configuration.
//
// Every setting can be given in four places. Later ones win:
//
//  1. built-in defaults,
//  2. a JSON file named with -config (or ROBBERBARONS_CONFIG),
//  3. environment variables ROBBERBARONS_<KEY_IN_UPPER_SNAKE_CASE>,
//     e.g. ROBBERBARONS_DATA_DIR or ROBBERBARONS_SANDBOX_SECCOMP,
//  4. command-line flags such as -data-dir or -sandbox-seccomp.
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/netip"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/rom/robberbarons/internal/game"
)

// EnvPrefix starts the name of every environment variable.
const EnvPrefix = "ROBBERBARONS_"

// Duration is a time.Duration that reads "15s"-style strings or a number of
// seconds from JSON and writes the string form.
type Duration struct{ time.Duration }

// MarshalJSON writes the duration as a Go duration string.
func (d Duration) MarshalJSON() ([]byte, error) { return json.Marshal(d.String()) }

// UnmarshalJSON accepts "1m30s" or a number of seconds.
func (d *Duration) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err == nil {
		return d.parse(s)
	}
	var n float64
	if err := json.Unmarshal(b, &n); err != nil {
		return fmt.Errorf("duration must be a string like \"15s\" or a number of seconds")
	}
	d.Duration = time.Duration(n * float64(time.Second))
	return nil
}

func (d *Duration) parse(s string) error {
	s = strings.TrimSpace(s)
	if n, err := strconv.ParseFloat(s, 64); err == nil {
		d.Duration = time.Duration(n * float64(time.Second))
		return nil
	}
	v, err := time.ParseDuration(s)
	if err != nil {
		return fmt.Errorf("invalid duration %q (use e.g. 15s, 2m or a number of seconds)", s)
	}
	d.Duration = v
	return nil
}

// Sandbox selects the self-confinement layers applied after start-up.
type Sandbox struct {
	NoNewPrivs       bool `json:"noNewPrivs"`
	Landlock         bool `json:"landlock"`
	Seccomp          bool `json:"seccomp"`
	DropCapabilities bool `json:"dropCapabilities"`
}

// Config is the effective server configuration.
type Config struct {
	Listen                 string   `json:"listen"`
	Port                   int      `json:"port"`
	DataDir                string   `json:"dataDir"`
	WebDir                 string   `json:"webDir"`
	TLSCert                string   `json:"tlsCert"`
	TLSKey                 string   `json:"tlsKey"`
	RedirectHTTPPort       int      `json:"redirectHTTPPort"`
	ACMEWebroot            string   `json:"acmeWebroot"`
	TrustedProxies         []string `json:"trustedProxies"`
	LogLevel               string   `json:"logLevel"`
	LogFormat              string   `json:"logFormat"`
	DefaultLanguage        string   `json:"defaultLanguage"`
	DefaultDifficulty      string   `json:"defaultDifficulty"`
	DefaultView            string   `json:"defaultView"`
	DemoIdleSeconds        int      `json:"demoIdleSeconds"`
	MaxScoresPerDifficulty int      `json:"maxScoresPerDifficulty"`
	ScoreRateLimit         int      `json:"scoreRateLimit"`
	MaxBodyBytes           int64    `json:"maxBodyBytes"`
	ReadTimeout            Duration `json:"readTimeout"`
	WriteTimeout           Duration `json:"writeTimeout"`
	IdleTimeout            Duration `json:"idleTimeout"`
	ShutdownTimeout        Duration `json:"shutdownTimeout"`
	FrameAncestors         []string `json:"frameAncestors"`
	Sandbox                Sandbox  `json:"sandbox"`
}

// Default returns the built-in defaults.
func Default() *Config {
	return &Config{
		Listen:                 "0.0.0.0",
		Port:                   8095,
		DataDir:                "./data",
		TrustedProxies:         []string{},
		LogLevel:               "info",
		LogFormat:              "text",
		DefaultLanguage:        "en",
		DefaultDifficulty:      "normal",
		DefaultView:            "2d",
		DemoIdleSeconds:        60,
		MaxScoresPerDifficulty: 100,
		ScoreRateLimit:         6,
		MaxBodyBytes:           8192,
		ReadTimeout:            Duration{15 * time.Second},
		WriteTimeout:           Duration{30 * time.Second},
		IdleTimeout:            Duration{120 * time.Second},
		ShutdownTimeout:        Duration{10 * time.Second},
		FrameAncestors:         []string{"'self'"},
		Sandbox:                Sandbox{NoNewPrivs: true, Landlock: true, Seccomp: true, DropCapabilities: true},
	}
}

// Options are the command-line actions that are not settings.
type Options struct {
	ConfigPath   string
	PrintConfig  bool
	CheckConfig  bool
	Version      bool
	SandboxCheck bool
}

// setting describes one configuration key and how to set it from text.
type setting struct {
	key   string // JSON key, dotted for nested objects
	flag  string
	usage string
	set   func(c *Config, v string) error
	get   func(c *Config) string
}

func strSetting(key, flagName, usage string, p func(*Config) *string) setting {
	return setting{key, flagName, usage,
		func(c *Config, v string) error { *p(c) = strings.TrimSpace(v); return nil },
		func(c *Config) string { return *p(c) }}
}

func intSetting(key, flagName, usage string, p func(*Config) *int) setting {
	return setting{key, flagName, usage,
		func(c *Config, v string) error {
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil {
				return fmt.Errorf("%q is not a whole number", v)
			}
			*p(c) = n
			return nil
		},
		func(c *Config) string { return strconv.Itoa(*p(c)) }}
}

func int64Setting(key, flagName, usage string, p func(*Config) *int64) setting {
	return setting{key, flagName, usage,
		func(c *Config, v string) error {
			n, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
			if err != nil {
				return fmt.Errorf("%q is not a whole number", v)
			}
			*p(c) = n
			return nil
		},
		func(c *Config) string { return strconv.FormatInt(*p(c), 10) }}
}

func boolSetting(key, flagName, usage string, p func(*Config) *bool) setting {
	return setting{key, flagName, usage,
		func(c *Config, v string) error {
			b, err := strconv.ParseBool(strings.TrimSpace(v))
			if err != nil {
				return fmt.Errorf("%q is not true or false", v)
			}
			*p(c) = b
			return nil
		},
		func(c *Config) string { return strconv.FormatBool(*p(c)) }}
}

func durSetting(key, flagName, usage string, p func(*Config) *Duration) setting {
	return setting{key, flagName, usage,
		func(c *Config, v string) error { return p(c).parse(v) },
		func(c *Config) string { return p(c).String() }}
}

func listSetting(key, flagName, usage string, p func(*Config) *[]string) setting {
	return setting{key, flagName, usage,
		func(c *Config, v string) error { *p(c) = SplitList(v); return nil },
		func(c *Config) string { return strings.Join(*p(c), ",") }}
}

// SplitList splits a comma or whitespace separated list.
func SplitList(v string) []string {
	out := []string{}
	for _, f := range strings.FieldsFunc(v, func(r rune) bool { return r == ',' || unicode.IsSpace(r) }) {
		out = append(out, f)
	}
	return out
}

var settings = []setting{
	strSetting("listen", "listen", "listen address (0.0.0.0, ::, 127.0.0.1, ...)", func(c *Config) *string { return &c.Listen }),
	intSetting("port", "port", "TCP port of the game server", func(c *Config) *int { return &c.Port }),
	strSetting("dataDir", "data-dir", "directory for persistent data (scores.json)", func(c *Config) *string { return &c.DataDir }),
	strSetting("webDir", "web-dir", "serve the client from this directory instead of the embedded copy (development)", func(c *Config) *string { return &c.WebDir }),
	strSetting("tlsCert", "tls-cert", "TLS certificate chain (PEM); HTTPS when set together with -tls-key", func(c *Config) *string { return &c.TLSCert }),
	strSetting("tlsKey", "tls-key", "TLS private key (PEM); reloaded on SIGHUP", func(c *Config) *string { return &c.TLSKey }),
	intSetting("redirectHTTPPort", "redirect-http-port", "also listen on this port with plain HTTP and redirect to HTTPS (0 = off)", func(c *Config) *int { return &c.RedirectHTTPPort }),
	strSetting("acmeWebroot", "acme-webroot", "serve /.well-known/acme-challenge/ from this directory on the redirect port", func(c *Config) *string { return &c.ACMEWebroot }),
	listSetting("trustedProxies", "trusted-proxies", "comma separated CIDRs/IPs whose X-Forwarded-For is trusted", func(c *Config) *[]string { return &c.TrustedProxies }),
	strSetting("logLevel", "log-level", "debug, info, warn or error", func(c *Config) *string { return &c.LogLevel }),
	strSetting("logFormat", "log-format", "text or json", func(c *Config) *string { return &c.LogFormat }),
	strSetting("defaultLanguage", "default-language", "language for new players: en or sv", func(c *Config) *string { return &c.DefaultLanguage }),
	strSetting("defaultDifficulty", "default-difficulty", "supereasy, easy, normal, hard, superhard or insane", func(c *Config) *string { return &c.DefaultDifficulty }),
	strSetting("defaultView", "default-view", "2d or 3d", func(c *Config) *string { return &c.DefaultView }),
	intSetting("demoIdleSeconds", "demo-idle-seconds", "start the demo after this many idle seconds on the title screen (0 = never)", func(c *Config) *int { return &c.DemoIdleSeconds }),
	intSetting("maxScoresPerDifficulty", "max-scores-per-difficulty", "scores kept per difficulty (the top 10 are shown)", func(c *Config) *int { return &c.MaxScoresPerDifficulty }),
	intSetting("scoreRateLimit", "score-rate-limit", "score submissions per minute and client IP (0 = unlimited)", func(c *Config) *int { return &c.ScoreRateLimit }),
	int64Setting("maxBodyBytes", "max-body-bytes", "largest accepted request body in bytes", func(c *Config) *int64 { return &c.MaxBodyBytes }),
	durSetting("readTimeout", "read-timeout", "HTTP read timeout", func(c *Config) *Duration { return &c.ReadTimeout }),
	durSetting("writeTimeout", "write-timeout", "HTTP write timeout", func(c *Config) *Duration { return &c.WriteTimeout }),
	durSetting("idleTimeout", "idle-timeout", "HTTP keep-alive idle timeout", func(c *Config) *Duration { return &c.IdleTimeout }),
	durSetting("shutdownTimeout", "shutdown-timeout", "grace period for open requests on SIGINT/SIGTERM", func(c *Config) *Duration { return &c.ShutdownTimeout }),
	listSetting("frameAncestors", "frame-ancestors", "who may embed the game in a frame: 'self', 'none' or origins like https://arcade.example.com", func(c *Config) *[]string { return &c.FrameAncestors }),
	boolSetting("sandbox.noNewPrivs", "sandbox-no-new-privs", "set no_new_privs (Linux)", func(c *Config) *bool { return &c.Sandbox.NoNewPrivs }),
	boolSetting("sandbox.landlock", "sandbox-landlock", "confine file and network access with Landlock (Linux >= 5.13)", func(c *Config) *bool { return &c.Sandbox.Landlock }),
	boolSetting("sandbox.seccomp", "sandbox-seccomp", "deny dangerous system calls with seccomp-BPF (Linux)", func(c *Config) *bool { return &c.Sandbox.Seccomp }),
	boolSetting("sandbox.dropCapabilities", "sandbox-drop-capabilities", "drop all Linux capabilities after binding the ports", func(c *Config) *bool { return &c.Sandbox.DropCapabilities }),
}

// EnvName returns the environment variable of a JSON key:
// "dataDir" -> ROBBERBARONS_DATA_DIR, "redirectHTTPPort" ->
// ROBBERBARONS_REDIRECT_HTTP_PORT, "sandbox.noNewPrivs" ->
// ROBBERBARONS_SANDBOX_NO_NEW_PRIVS.
func EnvName(key string) string {
	var b strings.Builder
	b.WriteString(EnvPrefix)
	rs := []rune(key)
	for i, r := range rs {
		switch {
		case r == '.':
			b.WriteByte('_')
			continue
		case unicode.IsUpper(r) && i > 0 && rs[i-1] != '.':
			prevLower := unicode.IsLower(rs[i-1]) || unicode.IsDigit(rs[i-1])
			nextLower := i+1 < len(rs) && unicode.IsLower(rs[i+1])
			if prevLower || (unicode.IsUpper(rs[i-1]) && nextLower) {
				b.WriteByte('_')
			}
		}
		b.WriteRune(unicode.ToUpper(r))
	}
	return b.String()
}

// Keys returns every configuration key with its flag and environment name,
// in documentation order.
func Keys() [][3]string {
	out := make([][3]string, 0, len(settings))
	for _, s := range settings {
		out = append(out, [3]string{s.key, "-" + s.flag, EnvName(s.key)})
	}
	return out
}

// Load builds the effective configuration from defaults, the config file,
// the environment (looked up with lookupEnv) and args. It returns
// flag.ErrHelp after printing the help for -h.
func Load(args []string, lookupEnv func(string) (string, bool), stderr io.Writer, version string) (*Config, Options, error) {
	var opts Options
	fs := flag.NewFlagSet("robberbarons", flag.ContinueOnError)
	fs.SetOutput(stderr)

	flagValues := map[string]string{}
	var order []string
	for _, s := range settings {
		s := s
		fs.Func(s.flag, s.usage, func(v string) error {
			if _, seen := flagValues[s.key]; !seen {
				order = append(order, s.key)
			}
			flagValues[s.key] = v
			return nil
		})
	}
	noSandbox := fs.Bool("no-sandbox", false, "disable every sandbox layer (debugging only)")
	fs.StringVar(&opts.ConfigPath, "config", "", "JSON configuration file")
	fs.BoolVar(&opts.PrintConfig, "print-config", false, "print the effective configuration as JSON and exit")
	fs.BoolVar(&opts.CheckConfig, "check-config", false, "validate the configuration and exit")
	fs.BoolVar(&opts.Version, "version", false, "print the version and exit")
	fs.BoolVar(&opts.SandboxCheck, "sandbox-check", false, "open the ports, apply the sandbox, report what is active and exit")
	fs.Usage = func() { usage(stderr, version) }

	if err := fs.Parse(args); err != nil {
		return nil, opts, err
	}
	if fs.NArg() > 0 {
		return nil, opts, fmt.Errorf("unexpected argument %q (see -h)", fs.Arg(0))
	}
	if opts.ConfigPath == "" {
		if v, ok := lookupEnv(EnvPrefix + "CONFIG"); ok {
			opts.ConfigPath = strings.TrimSpace(v)
		}
	}

	cfg := Default()
	if opts.ConfigPath != "" {
		if err := cfg.loadFile(opts.ConfigPath); err != nil {
			return nil, opts, err
		}
	}
	for _, s := range settings {
		if v, ok := lookupEnv(EnvName(s.key)); ok {
			if err := s.set(cfg, v); err != nil {
				return nil, opts, fmt.Errorf("environment %s: %w", EnvName(s.key), err)
			}
		}
	}
	if v, ok := lookupEnv(EnvPrefix + "NO_SANDBOX"); ok {
		if b, err := strconv.ParseBool(v); err == nil && b {
			*noSandbox = true
		}
	}
	byKey := map[string]setting{}
	for _, s := range settings {
		byKey[s.key] = s
	}
	for _, k := range order {
		s := byKey[k]
		if err := s.set(cfg, flagValues[k]); err != nil {
			return nil, opts, fmt.Errorf("flag -%s: %w", s.flag, err)
		}
	}
	if *noSandbox {
		cfg.Sandbox = Sandbox{}
	}
	if err := cfg.Validate(); err != nil {
		return nil, opts, err
	}
	return cfg, opts, nil
}

func (c *Config) loadFile(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("config file: %w", err)
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(c); err != nil {
		return fmt.Errorf("config file %s: %w", path, err)
	}
	if dec.More() {
		return fmt.Errorf("config file %s: trailing data after the JSON object", path)
	}
	return nil
}

var (
	originRe  = regexp.MustCompile(`^https?://(\*\.)?[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:(\d{1,5}|\*))?$`)
	logLevels = []string{"debug", "info", "warn", "error"}
)

// Validate checks every setting and normalises a few of them.
func (c *Config) Validate() error {
	var errs []error
	bad := func(format string, a ...any) { errs = append(errs, fmt.Errorf(format, a...)) }

	if strings.TrimSpace(c.Listen) == "" {
		bad("listen must not be empty")
	}
	if c.Port < 1 || c.Port > 65535 {
		bad("port %d is out of range 1-65535", c.Port)
	}
	if strings.TrimSpace(c.DataDir) == "" {
		bad("dataDir must not be empty")
	}
	if (c.TLSCert == "") != (c.TLSKey == "") {
		bad("tlsCert and tlsKey must be set together")
	}
	if c.RedirectHTTPPort < 0 || c.RedirectHTTPPort > 65535 {
		bad("redirectHTTPPort %d is out of range 0-65535", c.RedirectHTTPPort)
	}
	if c.RedirectHTTPPort != 0 && c.TLSCert == "" {
		bad("redirectHTTPPort needs TLS (tlsCert and tlsKey)")
	}
	if c.RedirectHTTPPort != 0 && c.RedirectHTTPPort == c.Port {
		bad("redirectHTTPPort must differ from port")
	}
	if c.ACMEWebroot != "" && c.RedirectHTTPPort == 0 {
		bad("acmeWebroot is served on the redirect port: set redirectHTTPPort as well")
	}
	if _, err := ParsePrefixes(c.TrustedProxies); err != nil {
		bad("trustedProxies: %v", err)
	}
	c.LogLevel = strings.ToLower(c.LogLevel)
	if !game.Contains(logLevels, c.LogLevel) {
		bad("logLevel %q must be one of %s", c.LogLevel, strings.Join(logLevels, ", "))
	}
	c.LogFormat = strings.ToLower(c.LogFormat)
	if c.LogFormat != "text" && c.LogFormat != "json" {
		bad("logFormat %q must be text or json", c.LogFormat)
	}
	c.DefaultLanguage = strings.ToLower(c.DefaultLanguage)
	if !game.Contains(game.Languages, c.DefaultLanguage) {
		bad("defaultLanguage %q must be one of %s", c.DefaultLanguage, strings.Join(game.Languages, ", "))
	}
	c.DefaultDifficulty = strings.ToLower(c.DefaultDifficulty)
	if !game.ValidDifficulty(c.DefaultDifficulty) {
		bad("defaultDifficulty %q must be one of %s", c.DefaultDifficulty, strings.Join(game.Difficulties, ", "))
	}
	c.DefaultView = strings.ToLower(c.DefaultView)
	if !game.Contains(game.Views, c.DefaultView) {
		bad("defaultView %q must be 2d or 3d", c.DefaultView)
	}
	if c.DemoIdleSeconds < 0 || c.DemoIdleSeconds > 3600 {
		bad("demoIdleSeconds %d is out of range 0-3600", c.DemoIdleSeconds)
	}
	if c.MaxScoresPerDifficulty < 10 || c.MaxScoresPerDifficulty > 10000 {
		bad("maxScoresPerDifficulty %d is out of range 10-10000", c.MaxScoresPerDifficulty)
	}
	if c.ScoreRateLimit < 0 || c.ScoreRateLimit > 10000 {
		bad("scoreRateLimit %d is out of range 0-10000", c.ScoreRateLimit)
	}
	if c.MaxBodyBytes < 512 || c.MaxBodyBytes > 1<<20 {
		bad("maxBodyBytes %d is out of range 512-1048576", c.MaxBodyBytes)
	}
	for name, d := range map[string]Duration{"readTimeout": c.ReadTimeout, "writeTimeout": c.WriteTimeout, "idleTimeout": c.IdleTimeout, "shutdownTimeout": c.ShutdownTimeout} {
		if d.Duration < time.Second || d.Duration > time.Hour {
			bad("%s %s is out of range 1s-1h", name, d)
		}
	}
	if len(c.FrameAncestors) == 0 {
		c.FrameAncestors = []string{"'none'"}
	}
	for i, a := range c.FrameAncestors {
		switch strings.ToLower(a) {
		case "'self'", "self":
			c.FrameAncestors[i] = "'self'"
		case "'none'", "none":
			c.FrameAncestors[i] = "'none'"
			if len(c.FrameAncestors) > 1 {
				bad("frameAncestors: 'none' cannot be combined with other sources")
			}
		default:
			if !originRe.MatchString(a) {
				bad("frameAncestors: %q is not 'self', 'none' or an origin like https://arcade.example.com", a)
			}
		}
	}
	return errors.Join(errs...)
}

// ParsePrefixes parses CIDRs and single IP addresses.
func ParsePrefixes(list []string) ([]netip.Prefix, error) {
	out := make([]netip.Prefix, 0, len(list))
	for _, s := range list {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		if p, err := netip.ParsePrefix(s); err == nil {
			out = append(out, p.Masked())
			continue
		}
		a, err := netip.ParseAddr(s)
		if err != nil {
			return nil, fmt.Errorf("%q is neither a CIDR nor an IP address", s)
		}
		out = append(out, netip.PrefixFrom(a.Unmap(), a.Unmap().BitLen()))
	}
	return out, nil
}

// TLS reports whether HTTPS is configured.
func (c *Config) TLS() bool { return c.TLSCert != "" && c.TLSKey != "" }

// JSON returns the configuration as indented JSON.
func (c *Config) JSON() []byte {
	b, _ := json.MarshalIndent(c, "", "  ")
	return append(b, '\n')
}

func usage(w io.Writer, version string) {
	d := Default()
	fmt.Fprintf(w, `Robber Barons %s - a quirky wild-west crime caper for the browser.

Usage:
  robberbarons [flags]

Starts the game server; open http://<host>:<port>/ in a browser.
Settings come from (later wins): defaults < -config FILE < environment
variables %s<KEY> < flags. Durations accept 15s, 2m or seconds.

Actions:
  -config FILE        JSON configuration file (also %sCONFIG)
  -print-config       print the effective configuration as JSON and exit
  -check-config       validate the configuration and exit
  -sandbox-check      open the ports, apply the sandbox, report and exit
  -no-sandbox         disable every sandbox layer (debugging only)
  -version            print the version and exit
  -h, -help           show this help

Settings:
`, version, EnvPrefix, EnvPrefix)
	for _, s := range settings {
		def := s.get(d)
		if def == "" {
			def = `""`
		}
		fmt.Fprintf(w, "  -%s\n      %s\n      key %s, env %s, default %s\n", s.flag, s.usage, s.key, EnvName(s.key), def)
	}
	fmt.Fprintf(w, `
Examples:
  robberbarons -port 9000
  robberbarons -config /etc/robberbarons/config.json
  robberbarons -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem -port 8443
  %sPORT=9000 %sDEFAULT_LANGUAGE=sv robberbarons
`, EnvPrefix, EnvPrefix)
}
