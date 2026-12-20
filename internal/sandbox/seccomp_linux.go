//go:build linux

package sandbox

import (
	"runtime"
	"sort"
	"strconv"
	"syscall"
	"unsafe"
)

// classic BPF opcodes
const (
	bpfLD   = 0x00
	bpfW    = 0x00
	bpfABS  = 0x20
	bpfJMP  = 0x05
	bpfJEQ  = 0x10
	bpfJGE  = 0x30
	bpfJSET = 0x40
	bpfK    = 0x00
	bpfRET  = 0x06

	seccompRetKillProcess = 0x80000000
	seccompRetErrno       = 0x00050000
	seccompRetAllow       = 0x7fff0000

	seccompSetModeFilter   = 1
	seccompFilterFlagTsync = 1

	// struct seccomp_data offsets
	offNr   = 0
	offArch = 4
	offArg0 = 16 // low 32 bits on little-endian
	offArg2 = 32

	// Landlock's TCP rules do not apply to MPTCP sockets (Go listens with
	// MPTCP by default), so new MPTCP sockets are refused; Go falls back to
	// plain TCP, which Landlock does confine.
	ipprotoMPTCP = 262

	// CLONE_NEW* flags: creating namespaces is refused, plain thread and
	// process creation is not.
	cloneNamespaces = 0x00000080 | 0x00020000 | 0x02000000 | 0x04000000 | 0x08000000 | 0x10000000 | 0x20000000 | 0x40000000
)

type sockFilter struct {
	code uint16
	jt   uint8
	jf   uint8
	k    uint32
}

type sockFprog struct {
	len    uint16
	filter *sockFilter
}

func stmt(code uint16, k uint32) sockFilter { return sockFilter{code: code, k: k} }
func jump(code uint16, k uint32, jt, jf uint8) sockFilter {
	return sockFilter{code: code, jt: jt, jf: jf, k: k}
}

// buildFilter returns the BPF program: kill on a foreign architecture,
// EPERM for x32 calls, namespace flags in clone and every denied call,
// EPROTONOSUPPORT for MPTCP sockets, ENOSYS for clone3 (whose flags cannot be inspected; callers fall back
// to clone), allow everything else.
func buildFilter() []sockFilter {
	eperm := uint32(seccompRetErrno | uint32(syscall.EPERM))
	p := []sockFilter{
		stmt(bpfLD|bpfW|bpfABS, offArch),
		jump(bpfJMP|bpfJEQ|bpfK, auditArch, 1, 0),
		stmt(bpfRET|bpfK, seccompRetKillProcess),
		stmt(bpfLD|bpfW|bpfABS, offNr),
	}
	if x32SyscallBit != 0 {
		p = append(p,
			jump(bpfJMP|bpfJGE|bpfK, x32SyscallBit, 0, 1),
			stmt(bpfRET|bpfK, eperm))
	}
	p = append(p,
		jump(bpfJMP|bpfJEQ|bpfK, sysClone, 0, 4),
		stmt(bpfLD|bpfW|bpfABS, offArg0),
		jump(bpfJMP|bpfJSET|bpfK, cloneNamespaces, 0, 1),
		stmt(bpfRET|bpfK, eperm),
		stmt(bpfRET|bpfK, seccompRetAllow),
		jump(bpfJMP|bpfJEQ|bpfK, sysSocket, 0, 4),
		stmt(bpfLD|bpfW|bpfABS, offArg2),
		jump(bpfJMP|bpfJEQ|bpfK, ipprotoMPTCP, 0, 1),
		stmt(bpfRET|bpfK, seccompRetErrno|uint32(syscall.EPROTONOSUPPORT)),
		stmt(bpfRET|bpfK, seccompRetAllow),
		jump(bpfJMP|bpfJEQ|bpfK, sysClone3, 0, 1),
		stmt(bpfRET|bpfK, seccompRetErrno|uint32(syscall.ENOSYS)),
	)
	for _, nr := range deniedNumbers() {
		p = append(p,
			jump(bpfJMP|bpfJEQ|bpfK, uint32(nr), 0, 1),
			stmt(bpfRET|bpfK, eperm))
	}
	return append(p, stmt(bpfRET|bpfK, seccompRetAllow))
}

func deniedNumbers() []uintptr {
	nrs := make([]uintptr, 0, len(deniedSyscalls))
	for _, nr := range deniedSyscalls {
		nrs = append(nrs, nr)
	}
	sort.Slice(nrs, func(i, j int) bool { return nrs[i] < nrs[j] })
	return nrs
}

// DeniedSyscalls returns the names of the system calls the filter refuses.
func DeniedSyscalls() []string {
	names := make([]string, 0, len(deniedSyscalls)+2)
	for n := range deniedSyscalls {
		names = append(names, n)
	}
	sort.Strings(names)
	return names
}

func applySeccomp(r *Report) {
	if auditArch == 0 {
		r.add("seccomp", Unsupported, "no system call table for %s", runtime.GOARCH)
		return
	}
	filter := buildFilter()
	prog := sockFprog{len: uint16(len(filter)), filter: &filter[0]}
	ret, _, e := syscall.RawSyscall(sysSeccomp, seccompSetModeFilter, seccompFilterFlagTsync, uintptr(unsafe.Pointer(&prog)))
	runtime.KeepAlive(filter)
	runtime.KeepAlive(&prog)
	switch {
	case e == syscall.ENOSYS || e == syscall.EINVAL:
		r.add("seccomp", Unsupported, "kernel without seccomp filter support: %v", e)
	case e != 0:
		r.add("seccomp", Failed, "seccomp(SET_MODE_FILTER, TSYNC): %v", e)
	case ret != 0:
		r.add("seccomp", Failed, "thread %d could not be synchronised", ret)
	default:
		r.add("seccomp", Applied, "%s deny list on all threads (TSYNC): %s system calls return EPERM, "+
			"clone with namespace flags EPERM, MPTCP sockets EPROTONOSUPPORT, clone3 ENOSYS, foreign architecture killed (%d BPF instructions)",
			archName, strconv.Itoa(len(deniedSyscalls)), len(filter))
	}
}
