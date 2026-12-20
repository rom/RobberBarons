//go:build linux

package sandbox

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"unsafe"
)

// Landlock access rights (include/uapi/linux/landlock.h).
const (
	llExecute    = 1 << 0
	llWriteFile  = 1 << 1
	llReadFile   = 1 << 2
	llReadDir    = 1 << 3
	llRemoveDir  = 1 << 4
	llRemoveFile = 1 << 5
	llMakeChar   = 1 << 6
	llMakeDir    = 1 << 7
	llMakeReg    = 1 << 8
	llMakeSock   = 1 << 9
	llMakeFifo   = 1 << 10
	llMakeBlock  = 1 << 11
	llMakeSym    = 1 << 12
	llRefer      = 1 << 13 // ABI 2
	llTruncate   = 1 << 14 // ABI 3
	llIoctlDev   = 1 << 15 // ABI 5

	llNetBindTCP    = 1 << 0 // ABI 4
	llNetConnectTCP = 1 << 1 // ABI 4

	llScopeAbstractUnix = 1 << 0 // ABI 6
	llScopeSignal       = 1 << 1 // ABI 6

	llCreateRulesetVersion = 1 << 0
	llRulePathBeneath      = 1

	oPath = 0x200000 // O_PATH (same value on x86_64 and aarch64)

	llFileRights = llExecute | llWriteFile | llReadFile | llTruncate | llIoctlDev
	llReadRights = llReadFile | llReadDir
	llRWRights   = llReadRights | llWriteFile | llRemoveDir | llRemoveFile | llMakeDir | llMakeReg | llRefer | llTruncate
)

// LandlockABI returns the kernel's Landlock ABI version, or 0 when
// Landlock is unavailable (old kernel, disabled at boot, unsupported arch).
func LandlockABI() int {
	if sysLandlockCreateRuleset == 0 {
		return 0
	}
	r, _, e := syscall.RawSyscall(sysLandlockCreateRuleset, 0, 0, llCreateRulesetVersion)
	if e != 0 {
		return 0
	}
	return int(r)
}

func handledFS(abi int) uint64 {
	h := uint64(llMakeSym<<1 - 1) // ABI 1: bits 0-12
	if abi >= 2 {
		h |= llRefer
	}
	if abi >= 3 {
		h |= llTruncate
	}
	if abi >= 5 {
		h |= llIoctlDev
	}
	return h
}

func applyLandlock(r *Report, readOnly, readWrite []string) {
	abi := LandlockABI()
	if abi <= 0 {
		r.add("landlock", Unsupported, "kernel without Landlock (needs Linux >= 5.13 with lsm=landlock)")
		return
	}
	fsMask := handledFS(abi)
	attr := [3]uint64{fsMask, 0, 0}
	size := uintptr(8)
	var extra []string
	if abi >= 4 {
		attr[1] = llNetBindTCP | llNetConnectTCP // no rules: no new binds or connects
		size = 16
		extra = append(extra, "tcp bind/connect denied")
	}
	if abi >= 6 {
		attr[2] = llScopeAbstractUnix | llScopeSignal
		size = 24
		extra = append(extra, "signals and abstract unix sockets scoped")
	}
	fd, _, e := syscall.RawSyscall(sysLandlockCreateRuleset, uintptr(unsafe.Pointer(&attr[0])), size, 0)
	runtime.KeepAlive(&attr)
	if e != 0 {
		r.add("landlock", Failed, "landlock_create_ruleset (ABI %d): %v", abi, e)
		return
	}
	defer syscall.Close(int(fd))

	var ro, rw, missing []string
	add := func(path string, rights uint64) error {
		pfd, err := syscall.Open(path, oPath|syscall.O_CLOEXEC, 0)
		if err != nil {
			return err
		}
		defer syscall.Close(pfd)
		var st syscall.Stat_t
		if err := syscall.Fstat(pfd, &st); err != nil {
			return err
		}
		if st.Mode&syscall.S_IFMT != syscall.S_IFDIR {
			rights &= llFileRights
		}
		rights &= fsMask
		// struct landlock_path_beneath_attr is packed: u64 + s32.
		var buf [12]byte
		*(*uint64)(unsafe.Pointer(&buf[0])) = rights
		*(*int32)(unsafe.Pointer(&buf[8])) = int32(pfd)
		_, _, e := syscall.RawSyscall6(sysLandlockAddRule, fd, llRulePathBeneath, uintptr(unsafe.Pointer(&buf[0])), 0, 0, 0)
		runtime.KeepAlive(&buf)
		if e != 0 {
			return e
		}
		return nil
	}
	for _, p := range dedupe(readWrite) {
		if err := add(p, llRWRights); err != nil {
			if errors.Is(err, syscall.ENOENT) {
				missing = append(missing, p)
				continue
			}
			r.add("landlock", Failed, "rule for %s: %v", p, err)
			return
		}
		rw = append(rw, p)
	}
	for _, p := range dedupe(readOnly) {
		if err := add(p, llReadRights); err != nil {
			if errors.Is(err, syscall.ENOENT) {
				missing = append(missing, p)
				continue
			}
			r.add("landlock", Failed, "rule for %s: %v", p, err)
			return
		}
		ro = append(ro, p)
	}
	if _, err := threadSyscall(sysLandlockRestrictSelf, fd, 0, 0, 0, 0); err != nil {
		r.add("landlock", Failed, "landlock_restrict_self: %v", err)
		return
	}
	detail := "ABI " + strconv.Itoa(abi) + " on " + scope() + "; read-write: " + list(rw) + "; read-only: " + list(ro)
	if len(extra) > 0 {
		detail += "; " + strings.Join(extra, "; ")
	}
	if len(missing) > 0 {
		detail += "; skipped missing: " + list(missing)
	}
	r.add("landlock", status(), "%s", detail)
}

func list(s []string) string {
	if len(s) == 0 {
		return "none"
	}
	return strings.Join(s, ", ")
}

func dedupe(paths []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, p := range paths {
		if p == "" {
			continue
		}
		if abs, err := filepath.Abs(p); err == nil {
			p = abs
		}
		if !seen[p] {
			seen[p] = true
			out = append(out, p)
		}
	}
	return out
}

// SystemReadOnlyPaths are the system files the server may read under
// Landlock (certificate stores, time zones, randomness, MIME types).
func SystemReadOnlyPaths() []string {
	paths := []string{"/etc/ssl", "/etc/pki", "/etc/ca-certificates", "/usr/share/zoneinfo", "/etc/localtime",
		"/etc/mime.types", "/dev/urandom", "/dev/null"}
	var out []string
	for _, p := range paths {
		if _, err := os.Stat(p); err == nil {
			out = append(out, p)
		}
	}
	return out
}
