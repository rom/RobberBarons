//go:build linux

package sandbox

import (
	"errors"
	"net"
	"os"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"unsafe"
)

const (
	prSetSecurebits     = 28
	prCapbsetRead       = 23
	prCapbsetDrop       = 24
	prSetNoNewPrivs     = 38
	prGetNoNewPrivs     = 39
	prCapAmbient        = 47
	prCapAmbientClear   = 4
	capSetpcap          = 8
	linuxCapabilityVer3 = 0x20080522
	// SECBIT_NOROOT | _LOCKED | NO_SETUID_FIXUP | _LOCKED | KEEP_CAPS_LOCKED |
	// NO_CAP_AMBIENT_RAISE | _LOCKED
	secureBits = 0x01 | 0x02 | 0x04 | 0x08 | 0x20 | 0x40 | 0x80
)

// allThreads reports whether syscall.AllThreadsSyscall works. It does not
// in binaries built with cgo; per-thread settings then only reach the
// calling thread, which is reported as "partial".
var allThreads = func() bool {
	_, _, e := syscall.AllThreadsSyscall(syscall.SYS_GETPID, 0, 0, 0)
	return e != syscall.ENOTSUP
}()

// threadSyscall runs a per-thread system call on every thread of the
// process (or only the current one in cgo builds).
func threadSyscall(trap, a1, a2, a3, a4, a5 uintptr) (uintptr, error) {
	var r uintptr
	var e syscall.Errno
	if allThreads {
		r, _, e = syscall.AllThreadsSyscall6(trap, a1, a2, a3, a4, a5, 0)
	} else {
		r, _, e = syscall.RawSyscall6(trap, a1, a2, a3, a4, a5, 0)
	}
	if e != 0 {
		return r, e
	}
	return r, nil
}

func prctl(option, a2, a3, a4, a5 uintptr) (uintptr, error) {
	r, _, e := syscall.RawSyscall6(syscall.SYS_PRCTL, option, a2, a3, a4, a5, 0)
	if e != 0 {
		return r, e
	}
	return r, nil
}

func scope() string {
	if allThreads {
		return "all threads"
	}
	return "current thread only (cgo build)"
}

func status() Status {
	if allThreads {
		return Applied
	}
	return Partial
}

// Apply enables the selected layers and reports the outcome of each.
func Apply(opts Options) Report {
	var r Report
	if !allThreads {
		// Keep the confined thread for the goroutine calling Apply.
		runtime.LockOSThread()
	}
	needNNP := opts.NoNewPrivs || opts.Landlock || opts.Seccomp
	switch {
	case !needNNP:
		r.add("no_new_privs", Disabled, "turned off in the configuration")
	default:
		if _, err := threadSyscall(syscall.SYS_PRCTL, prSetNoNewPrivs, 1, 0, 0, 0); err != nil {
			r.add("no_new_privs", Failed, "prctl(PR_SET_NO_NEW_PRIVS): %v", err)
		} else {
			note := ""
			if !opts.NoNewPrivs {
				note = " (required by Landlock/seccomp)"
			}
			r.add("no_new_privs", status(), "set on %s%s", scope(), note)
		}
	}

	if opts.DropCapabilities {
		dropCapabilities(&r)
	} else {
		r.add("capabilities", Disabled, "turned off in the configuration")
	}

	if opts.Landlock {
		applyLandlock(&r, opts.ReadOnly, opts.ReadWrite)
	} else {
		r.add("landlock", Disabled, "turned off in the configuration")
	}

	if opts.Seccomp {
		applySeccomp(&r)
	} else {
		r.add("seccomp", Disabled, "turned off in the configuration")
	}
	return r
}

// --- capabilities -----------------------------------------------------------------

type capHeader struct {
	version uint32
	pid     int32
}

type capData struct {
	effective, permitted, inheritable uint32
}

func capget() ([2]capData, error) {
	hdr := capHeader{version: linuxCapabilityVer3}
	var data [2]capData
	_, _, e := syscall.RawSyscall(syscall.SYS_CAPGET, uintptr(unsafe.Pointer(&hdr)), uintptr(unsafe.Pointer(&data[0])), 0)
	if e != 0 {
		return data, e
	}
	return data, nil
}

func lastCap() int {
	if b, err := os.ReadFile("/proc/sys/kernel/cap_last_cap"); err == nil {
		if n, err := strconv.Atoi(strings.TrimSpace(string(b))); err == nil && n > 0 && n < 64 {
			return n
		}
	}
	n := 0
	for c := 0; c < 64; c++ {
		if _, err := prctl(prCapbsetRead, uintptr(c), 0, 0, 0); err != nil {
			break
		}
		n = c
	}
	return n
}

func boundingCount(last int) int {
	n := 0
	for c := 0; c <= last; c++ {
		if v, err := prctl(prCapbsetRead, uintptr(c), 0, 0, 0); err == nil && v == 1 {
			n++
		}
	}
	return n
}

func dropCapabilities(r *Report) {
	var notes []string
	if _, err := threadSyscall(syscall.SYS_PRCTL, prCapAmbient, prCapAmbientClear, 0, 0, 0); err != nil && !errors.Is(err, syscall.EINVAL) {
		notes = append(notes, "ambient: "+err.Error())
	}
	before, err := capget()
	if err != nil {
		r.add("capabilities", Failed, "capget: %v", err)
		return
	}
	last := lastCap()
	if before[0].effective&(1<<capSetpcap) != 0 {
		if _, err := threadSyscall(syscall.SYS_PRCTL, prSetSecurebits, secureBits, 0, 0, 0); err != nil {
			notes = append(notes, "securebits: "+err.Error())
		}
		for c := 0; c <= last; c++ {
			if v, err := prctl(prCapbsetRead, uintptr(c), 0, 0, 0); err != nil || v != 1 {
				continue
			}
			if _, err := threadSyscall(syscall.SYS_PRCTL, prCapbsetDrop, uintptr(c), 0, 0, 0); err != nil {
				notes = append(notes, "bounding cap "+strconv.Itoa(c)+": "+err.Error())
				break
			}
		}
	}
	hdr := capHeader{version: linuxCapabilityVer3}
	var zero [2]capData
	if _, err := threadSyscall(syscall.SYS_CAPSET, uintptr(unsafe.Pointer(&hdr)), uintptr(unsafe.Pointer(&zero[0])), 0, 0, 0); err != nil {
		r.add("capabilities", Failed, "capset: %v", err)
		return
	}
	runtime.KeepAlive(&hdr)
	runtime.KeepAlive(&zero)
	after, err := capget()
	if err != nil || after[0] != (capData{}) || after[1] != (capData{}) {
		r.add("capabilities", Failed, "capabilities still present after capset")
		return
	}
	if n := boundingCount(last); n > 0 {
		notes = append(notes, strconv.Itoa(n)+" caps left in the bounding set (no CAP_SETPCAP; harmless with no_new_privs)")
	} else {
		notes = append(notes, "bounding set empty")
	}
	st := status()
	r.add("capabilities", st, "effective/permitted/inheritable/ambient cleared on %s; %s", scope(), strings.Join(notes, "; "))
}

// --- verification -------------------------------------------------------------------

// Verify probes the layers reported as applied. deniedPath must be a
// directory outside every allowed path (e.g. "/").
func Verify(rep Report, deniedPath string) []Probe {
	var out []Probe
	if l, ok := rep.Get("no_new_privs"); ok && (l.Status == Applied || l.Status == Partial) {
		v, err := prctl(prGetNoNewPrivs, 0, 0, 0, 0)
		out = append(out, Probe{"no_new_privs", err == nil && v == 1, "PR_GET_NO_NEW_PRIVS=" + strconv.Itoa(int(v))})
	}
	if l, ok := rep.Get("capabilities"); ok && (l.Status == Applied || l.Status == Partial) {
		d, err := capget()
		ok := err == nil && d[0] == (capData{}) && d[1] == (capData{})
		out = append(out, Probe{"capabilities", ok, "capget effective/permitted/inheritable all zero"})
	}
	if l, ok := rep.Get("landlock"); ok && (l.Status == Applied || l.Status == Partial) {
		fd, err := syscall.Open(deniedPath, syscall.O_RDONLY|syscall.O_DIRECTORY|syscall.O_CLOEXEC, 0)
		if err == nil {
			syscall.Close(fd)
		}
		out = append(out, Probe{"landlock-fs", errors.Is(err, syscall.EACCES), "open " + deniedPath + ": " + errString(err)})
		if strings.Contains(l.Detail, "tcp bind/connect denied") {
			// Plain TCP: Landlock does not cover MPTCP sockets, which
			// seccomp refuses instead (see buildFilter).
			err := rawBind(47391)
			out = append(out, Probe{"landlock-bind", errors.Is(err, syscall.EACCES), "bind 127.0.0.1:47391: " + errString(err)})
			c, err := net.Dial("tcp", "127.0.0.1:1")
			if err == nil {
				c.Close()
			}
			out = append(out, Probe{"landlock-conn", errors.Is(err, syscall.EACCES), "connect 127.0.0.1:1: " + errString(err)})
		}
	}
	if l, ok := rep.Get("seccomp"); ok && l.Status == Applied {
		_, _, e := syscall.RawSyscall(sysPersonality, 0xffffffff, 0, 0)
		out = append(out, Probe{"seccomp", e == syscall.EPERM, "personality(query): " + errString(errnoErr(e))})
		fd, err := syscall.Socket(syscall.AF_INET, syscall.SOCK_STREAM|syscall.SOCK_CLOEXEC, ipprotoMPTCP)
		if err == nil {
			syscall.Close(fd)
		}
		out = append(out, Probe{"seccomp-mptcp", errors.Is(err, syscall.EPROTONOSUPPORT), "socket(MPTCP): " + errString(err)})
	}
	return out
}

func errnoErr(e syscall.Errno) error {
	if e == 0 {
		return nil
	}
	return e
}

func errString(err error) string {
	if err == nil {
		return "allowed"
	}
	return err.Error()
}

func rawBind(port int) error {
	fd, err := syscall.Socket(syscall.AF_INET, syscall.SOCK_STREAM|syscall.SOCK_CLOEXEC, 0)
	if err != nil {
		return err
	}
	defer syscall.Close(fd)
	return syscall.Bind(fd, &syscall.SockaddrInet4{Port: port, Addr: [4]byte{127, 0, 0, 1}})
}
