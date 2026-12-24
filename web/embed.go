// Package web embeds the browser client of Robber Barons.
package web

import "embed"

// FS holds the static client: index.html, js/, css/, vendor/ and assets.
//
//go:embed index.html css js vendor img favicon.svg manifest.webmanifest
var FS embed.FS
