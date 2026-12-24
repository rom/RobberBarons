// Package sandbox confines the running server process on Linux.
//
// Once the listening sockets are open and the data directory exists, Apply
// turns on, in this order:
//
//   - no_new_privs: execve can never gain privileges again (setuid bits,
//     file capabilities); also required by Landlock and seccomp;
//   - capability drop: ambient, bounding, effective, permitted and
//     inheritable sets are cleared (useful when started as root or with
//     CAP_NET_BIND_SERVICE for a port below 1024);
//   - Landlock: the file system becomes read-only for the client files, TLS
//     certificates and a few system files, read-write for the data
//     directory, and invisible everywhere else. With Landlock ABI 4 no new
//     TCP port can be bound or connected to; ABI 6 also scopes signals and
//     abstract UNIX sockets;
//   - seccomp-BPF: a deny list of system calls the server never needs
//     (mount, ptrace, bpf, kexec, module loading, namespaces, execve, ...)
//     returns EPERM, on every thread (TSYNC). A wrong architecture kills
//     the process.
//
// Every layer is best effort: an old kernel or an outer sandbox that
// forbids a step is logged and the remaining layers are still applied.
// Nothing is ever loosened.
package sandbox

import (
	"fmt"
	"strings"
)

// Options select the layers and the paths Landlock allows.
type Options struct {
	NoNewPrivs       bool
	DropCapabilities bool
	Landlock         bool
	Seccomp          bool
	// ReadOnly paths (files or directories) stay readable.
	ReadOnly []string
	// ReadWrite directories stay readable and writable.
	ReadWrite []string
}

// Status of one layer.
type Status string

// Possible layer states.
const (
	Applied     Status = "applied"
	Partial     Status = "partial"
	Unsupported Status = "unsupported"
	Failed      Status = "failed"
	Disabled    Status = "disabled"
)

// Layer is the outcome of one sandbox layer.
type Layer struct {
	Name   string `json:"name"`
	Status Status `json:"status"`
	Detail string `json:"detail,omitempty"`
}

// Report lists what Apply did.
type Report struct {
	Layers []Layer `json:"layers"`
}

func (r *Report) add(name string, st Status, format string, a ...any) {
	r.Layers = append(r.Layers, Layer{Name: name, Status: st, Detail: fmt.Sprintf(format, a...)})
}

// Get returns the layer with the given name.
func (r Report) Get(name string) (Layer, bool) {
	for _, l := range r.Layers {
		if l.Name == name {
			return l, true
		}
	}
	return Layer{}, false
}

// String formats the report as one line per layer.
func (r Report) String() string {
	var b strings.Builder
	for _, l := range r.Layers {
		fmt.Fprintf(&b, "%-13s %-11s %s\n", l.Name, l.Status, l.Detail)
	}
	return b.String()
}

// Probe is the result of a self test after Apply.
type Probe struct {
	Name   string `json:"name"`
	OK     bool   `json:"ok"`
	Detail string `json:"detail"`
}
