//go:build !linux

package sandbox

// Apply does nothing outside Linux: the layers are Linux kernel features.
func Apply(opts Options) Report {
	var r Report
	for _, n := range []string{"no_new_privs", "capabilities", "landlock", "seccomp"} {
		r.add(n, Unsupported, "not available on this operating system")
	}
	return r
}

// Verify has nothing to check outside Linux.
func Verify(rep Report, deniedPath string) []Probe { return nil }

// SystemReadOnlyPaths has nothing to list outside Linux: there is no Landlock.
func SystemReadOnlyPaths() []string { return nil }
