//go:build linux && !amd64 && !arm64

package sandbox

func stdlibNumbers() map[string]uintptr { return nil }
