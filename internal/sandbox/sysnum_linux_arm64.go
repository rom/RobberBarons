//go:build linux && arm64

package sandbox

const (
	auditArch                = 0xC00000B7 // AUDIT_ARCH_AARCH64
	archName                 = "aarch64"
	x32SyscallBit            = 0 // no x32 on arm64
	sysSeccomp               = 277
	sysClone                 = 220
	sysClone3                = 435
	sysSocket                = 198
	sysPersonality           = 92
	sysLandlockCreateRuleset = 444
	sysLandlockAddRule       = 445
	sysLandlockRestrictSelf  = 446
)

// deniedSyscalls answer EPERM. Numbers from include/uapi/asm-generic/unistd.h.
var deniedSyscalls = map[string]uintptr{
	"lookup_dcookie":    18,
	"umount2":           39,
	"mount":             40,
	"pivot_root":        41,
	"nfsservctl":        42,
	"chroot":            51,
	"vhangup":           58,
	"quotactl":          60,
	"acct":              89,
	"personality":       92,
	"unshare":           97,
	"kexec_load":        104,
	"init_module":       105,
	"delete_module":     106,
	"clock_settime":     112,
	"syslog":            116,
	"ptrace":            117,
	"reboot":            142,
	"sethostname":       161,
	"setdomainname":     162,
	"settimeofday":      170,
	"adjtimex":          171,
	"add_key":           217,
	"request_key":       218,
	"keyctl":            219,
	"execve":            221,
	"swapon":            224,
	"swapoff":           225,
	"perf_event_open":   241,
	"fanotify_init":     262,
	"name_to_handle_at": 264,
	"open_by_handle_at": 265,
	"clock_adjtime":     266,
	"setns":             268,
	"process_vm_readv":  270,
	"process_vm_writev": 271,
	"kcmp":              272,
	"finit_module":      273,
	"bpf":               280,
	"execveat":          281,
	"userfaultfd":       282,
	"kexec_file_load":   294,
	"io_uring_setup":    425,
	"io_uring_enter":    426,
	"io_uring_register": 427,
	"open_tree":         428,
	"move_mount":        429,
	"fsopen":            430,
	"fsconfig":          431,
	"fsmount":           432,
	"fspick":            433,
	"pidfd_getfd":       438,
	"process_madvise":   440,
	"mount_setattr":     442,
	"quotactl_fd":       443,
}
