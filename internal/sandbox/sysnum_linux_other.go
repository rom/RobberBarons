//go:build linux && !amd64 && !arm64

package sandbox

// Seccomp and Landlock are only wired up for x86_64 and aarch64; other
// architectures get no_new_privs and the capability drop.
const (
	auditArch                = 0
	archName                 = "unsupported"
	x32SyscallBit            = 0
	sysSeccomp               = 0
	sysClone                 = 0
	sysClone3                = 0
	sysSocket                = 0
	sysPersonality           = 0
	sysLandlockCreateRuleset = 0
	sysLandlockAddRule       = 0
	sysLandlockRestrictSelf  = 0
)

var deniedSyscalls = map[string]uintptr{}
