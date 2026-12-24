//go:build linux && amd64

package sandbox

import "syscall"

// stdlibNumbers are the numbers the (frozen) syscall package knows.
func stdlibNumbers() map[string]uintptr {
	return map[string]uintptr{
		"execve": syscall.SYS_EXECVE, "ptrace": syscall.SYS_PTRACE, "syslog": syscall.SYS_SYSLOG,
		"uselib": syscall.SYS_USELIB, "personality": syscall.SYS_PERSONALITY, "ustat": syscall.SYS_USTAT,
		"sysfs": syscall.SYS_SYSFS, "vhangup": syscall.SYS_VHANGUP, "modify_ldt": syscall.SYS_MODIFY_LDT,
		"pivot_root": syscall.SYS_PIVOT_ROOT, "_sysctl": syscall.SYS__SYSCTL, "adjtimex": syscall.SYS_ADJTIMEX,
		"chroot": syscall.SYS_CHROOT, "acct": syscall.SYS_ACCT, "settimeofday": syscall.SYS_SETTIMEOFDAY,
		"mount": syscall.SYS_MOUNT, "umount2": syscall.SYS_UMOUNT2, "swapon": syscall.SYS_SWAPON,
		"swapoff": syscall.SYS_SWAPOFF, "reboot": syscall.SYS_REBOOT, "sethostname": syscall.SYS_SETHOSTNAME,
		"setdomainname": syscall.SYS_SETDOMAINNAME, "iopl": syscall.SYS_IOPL, "ioperm": syscall.SYS_IOPERM,
		"create_module": syscall.SYS_CREATE_MODULE, "init_module": syscall.SYS_INIT_MODULE,
		"delete_module": syscall.SYS_DELETE_MODULE, "get_kernel_syms": syscall.SYS_GET_KERNEL_SYMS,
		"query_module": syscall.SYS_QUERY_MODULE, "quotactl": syscall.SYS_QUOTACTL,
		"nfsservctl": syscall.SYS_NFSSERVCTL, "lookup_dcookie": syscall.SYS_LOOKUP_DCOOKIE,
		"clock_settime": syscall.SYS_CLOCK_SETTIME, "kexec_load": syscall.SYS_KEXEC_LOAD,
		"add_key": syscall.SYS_ADD_KEY, "request_key": syscall.SYS_REQUEST_KEY, "keyctl": syscall.SYS_KEYCTL,
		"unshare": syscall.SYS_UNSHARE, "perf_event_open": syscall.SYS_PERF_EVENT_OPEN,
		"fanotify_init": syscall.SYS_FANOTIFY_INIT,
	}
}
