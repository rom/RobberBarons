package server

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"
)

// mimeTypes overrides the platform MIME database, which differs between
// distributions and is often missing in containers.
var mimeTypes = map[string]string{
	".html":        "text/html; charset=utf-8",
	".htm":         "text/html; charset=utf-8",
	".js":          "text/javascript; charset=utf-8",
	".mjs":         "text/javascript; charset=utf-8",
	".css":         "text/css; charset=utf-8",
	".json":        "application/json",
	".map":         "application/json",
	".webmanifest": "application/manifest+json",
	".svg":         "image/svg+xml",
	".png":         "image/png",
	".jpg":         "image/jpeg",
	".jpeg":        "image/jpeg",
	".gif":         "image/gif",
	".webp":        "image/webp",
	".avif":        "image/avif",
	".ico":         "image/x-icon",
	".woff2":       "font/woff2",
	".woff":        "font/woff",
	".ttf":         "font/ttf",
	".otf":         "font/otf",
	".mp3":         "audio/mpeg",
	".ogg":         "audio/ogg",
	".oga":         "audio/ogg",
	".opus":        "audio/ogg",
	".wav":         "audio/wav",
	".m4a":         "audio/mp4",
	".mp4":         "video/mp4",
	".webm":        "video/webm",
	".glb":         "model/gltf-binary",
	".gltf":        "model/gltf+json",
	".wasm":        "application/wasm",
	".txt":         "text/plain; charset=utf-8",
	".md":          "text/markdown; charset=utf-8",
	".license":     "text/plain; charset=utf-8",
	".xml":         "application/xml",
}

var compressible = map[string]bool{
	".html": true, ".htm": true, ".js": true, ".mjs": true, ".css": true, ".json": true, ".map": true,
	".webmanifest": true, ".svg": true, ".txt": true, ".md": true, ".license": true, ".xml": true,
	".wasm": true, ".gltf": true, ".ico": true, ".wav": true,
}

func contentType(name string) string {
	ext := strings.ToLower(path.Ext(name))
	if t, ok := mimeTypes[ext]; ok {
		return t
	}
	if t := mime.TypeByExtension(ext); t != "" {
		return t
	}
	return "application/octet-stream"
}

// noCache reports files that must be revalidated on every load, so a new
// release is picked up at once: the page itself, the manifest and a
// service worker.
func noCache(name string) bool {
	ext := strings.ToLower(path.Ext(name))
	return ext == ".html" || ext == ".htm" || ext == ".webmanifest" || path.Base(name) == "sw.js"
}

type asset struct {
	data  []byte
	gz    []byte // nil when not worth compressing
	etag  string
	ctype string
}

// staticHandler serves the browser client. Embedded files are cached in
// memory with an ETag and a gzip variant; files from a development webDir
// are read on every request.
type staticHandler struct {
	fsys   fs.FS
	cache  bool
	mu     sync.RWMutex
	assets map[string]*asset
}

func newStaticHandler(fsys fs.FS, cache bool) *staticHandler {
	return &staticHandler{fsys: fsys, cache: cache, assets: map[string]*asset{}}
}

// cleanName maps a URL path to a file name in the FS or "" when the path
// must not be served (hidden files, odd characters, directories).
func cleanName(urlPath string) string {
	if urlPath == "/" || urlPath == "" {
		return "index.html"
	}
	if strings.HasSuffix(urlPath, "/") || strings.ContainsAny(urlPath, "\\\x00") {
		return ""
	}
	name := strings.TrimPrefix(path.Clean("/"+urlPath), "/")
	if name == "" || !fs.ValidPath(name) {
		return ""
	}
	for _, seg := range strings.Split(name, "/") {
		if strings.HasPrefix(seg, ".") {
			return ""
		}
	}
	return name
}

func (h *staticHandler) load(name string) (*asset, error) {
	if h.cache {
		h.mu.RLock()
		a := h.assets[name]
		h.mu.RUnlock()
		if a != nil {
			return a, nil
		}
	}
	f, err := h.fsys.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !st.Mode().IsRegular() {
		return nil, fs.ErrNotExist
	}
	data, err := io.ReadAll(io.LimitReader(f, 256<<20))
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(data)
	a := &asset{data: data, etag: `"` + hex.EncodeToString(sum[:12]) + `"`, ctype: contentType(name)}
	if h.cache && len(data) > 1024 && compressible[strings.ToLower(path.Ext(name))] {
		var buf bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
		_, _ = zw.Write(data)
		_ = zw.Close()
		if buf.Len() < len(data)*9/10 {
			a.gz = buf.Bytes()
		}
	}
	if h.cache {
		h.mu.Lock()
		h.assets[name] = a
		h.mu.Unlock()
	}
	return a, nil
}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		enc, params, _ := strings.Cut(part, ";")
		enc = strings.TrimSpace(enc)
		if !strings.EqualFold(enc, "gzip") && enc != "*" {
			continue
		}
		params = strings.ToLower(strings.ReplaceAll(params, " ", ""))
		if q, ok := strings.CutPrefix(params, "q="); ok {
			if v, err := strconv.ParseFloat(q, 64); err == nil && v == 0 {
				return false
			}
		}
		return true
	}
	return false
}

func (h *staticHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	name := cleanName(r.URL.Path)
	if name == "" {
		http.NotFound(w, r)
		return
	}
	a, err := h.load(name)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) || errors.Is(err, fs.ErrInvalid) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	hd := w.Header()
	hd.Set("Content-Type", a.ctype)
	if noCache(name) {
		hd.Set("Cache-Control", "no-cache")
	} else {
		hd.Set("Cache-Control", "public, max-age=3600")
	}
	body := a.data
	etag := a.etag
	if a.gz != nil {
		hd.Add("Vary", "Accept-Encoding")
		if acceptsGzip(r) {
			body = a.gz
			etag = strings.TrimSuffix(a.etag, `"`) + `-gz"`
			hd.Set("Content-Encoding", "gzip")
			r.Header.Del("Range") // ranges of compressed bytes confuse clients
		}
	}
	hd.Set("ETag", etag)
	// No Last-Modified: the content hash in the ETag decides freshness.
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
}
