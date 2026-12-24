//go:build linux

package sandbox

import (
	"encoding/binary"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
)

// runBPF is a tiny classic-BPF interpreter for the instructions the filter
// uses.
func runBPF(t *testing.T, prog []sockFilter, data []byte) uint32 {
	t.Helper()
	var a uint32
	for pc := 0; pc < len(prog); pc++ {
		in := prog[pc]
		switch in.code {
		case bpfLD | bpfW | bpfABS:
			a = binary.LittleEndian.Uint32(data[in.k:])
		case bpfJMP | bpfJEQ | bpfK:
			if a == in.k {
				pc += int(in.jt)
			} else {
				pc += int(in.jf)
			}
		case bpfJMP | bpfJGE | bpfK:
			if a >= in.k {
				pc += int(in.jt)
			} else {
				pc += int(in.jf)
			}
		case bpfJMP | bpfJSET | bpfK:
			if a&in.k != 0 {
				pc += int(in.jt)
			} else {
				pc += int(in.jf)
			}
		case bpfRET | bpfK:
			return in.k
		default:
			t.Fatalf("unknown opcode %#x", in.code)
		}
	}
	t.Fatal("program fell off the end")
	return 0
}

func seccompData(nr uint32, arch uint32, arg0 uint64) []byte {
	b := make([]byte, 64)
	binary.LittleEndian.PutUint32(b[0:], nr)
	binary.LittleEndian.PutUint32(b[4:], arch)
	binary.LittleEndian.PutUint64(b[16:], arg0)
	return b
}

func TestFilterLogic(t *testing.T) {
	if auditArch == 0 {
		t.Skip("no seccomp table for this architecture")
	}
	prog := buildFilter()
	if len(prog) > 4096 {
		t.Fatalf("filter too long: %d", len(prog))
	}
	eperm := uint32(seccompRetErrno | uint32(syscall.EPERM))
	cases := []struct {
		name string
		nr   uint32
		arch uint32
		arg0 uint64
		want uint32
	}{
		{"read", uint32(syscall.SYS_READ), auditArch, 0, seccompRetAllow},
		{"mount", uint32(deniedSyscalls["mount"]), auditArch, 0, eperm},
		{"ptrace", uint32(deniedSyscalls["ptrace"]), auditArch, 0, eperm},
		{"bpf", uint32(deniedSyscalls["bpf"]), auditArch, 0, eperm},
		{"execve", uint32(deniedSyscalls["execve"]), auditArch, 0, eperm},
		{"foreign arch", uint32(syscall.SYS_READ), 0x40000003, 0, seccompRetKillProcess},
		{"clone thread", sysClone, auditArch, 0x50f00, seccompRetAllow},
		{"clone newuser", sysClone, auditArch, 0x10000000, eperm},
		{"clone newns", sysClone, auditArch, 0x00020000 | 0x11, eperm},
		{"clone3", sysClone3, auditArch, 0, seccompRetErrno | uint32(syscall.ENOSYS)},
		{"landlock allowed", sysLandlockRestrictSelf, auditArch, 0, seccompRetAllow},
		{"seccomp allowed", sysSeccomp, auditArch, 0, seccompRetAllow},
		{"socket tcp", sysSocket, auditArch, 0, seccompRetAllow},
	}
	if x32SyscallBit != 0 {
		cases = append(cases, struct {
			name string
			nr   uint32
			arch uint32
			arg0 uint64
			want uint32
		}{"x32", x32SyscallBit | 0, auditArch, 0, eperm})
	}
	for _, c := range cases {
		if got := runBPF(t, prog, seccompData(c.nr, c.arch, c.arg0)); got != c.want {
			t.Errorf("%s: got %#x want %#x", c.name, got, c.want)
		}
	}
	for name, nr := range deniedSyscalls {
		if got := runBPF(t, prog, seccompData(uint32(nr), auditArch, 0)); got != eperm {
			t.Errorf("%s not denied", name)
		}
	}
}

func TestSyscallTableMatchesStdlib(t *testing.T) {
	known := stdlibNumbers()
	if len(known) == 0 {
		t.Skip("no reference numbers for this architecture")
	}
	for name, want := range known {
		got, ok := deniedSyscalls[name]
		if !ok {
			t.Errorf("%s missing from the table", name)
			continue
		}
		if got != want {
			t.Errorf("%s = %d, syscall package says %d", name, got, want)
		}
	}
	if sysClone != syscall.SYS_CLONE || sysPersonality != syscall.SYS_PERSONALITY {
		t.Error("clone/personality numbers differ")
	}
}

const childEnv = "ROBBERBARONS_SANDBOX_TEST_CHILD"

// TestApplyInChild re-runs the test binary; the child confines itself and
// reports what it could and could not do.
func TestApplyInChild(t *testing.T) {
	if dir := os.Getenv(childEnv); dir != "" {
		childMain(dir)
		return
	}
	dir := t.TempDir()
	cmd := exec.Command(os.Args[0], "-test.run=^TestApplyInChild$", "-test.v")
	cmd.Env = append(os.Environ(), childEnv+"="+dir)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("child failed: %v\n%s", err, out)
	}
	raw, err := os.ReadFile(filepath.Join(dir, "result.json"))
	if err != nil {
		t.Fatalf("no result: %v\n%s", err, out)
	}
	var res childResult
	if err := json.Unmarshal(raw, &res); err != nil {
		t.Fatal(err)
	}
	t.Logf("sandbox report:\n%s", res.Report)
	for _, p := range res.Probes {
		t.Logf("probe %-13s ok=%v %s", p.Name, p.OK, p.Detail)
		if !p.OK {
			t.Errorf("probe %s failed: %s", p.Name, p.Detail)
		}
	}
	if !res.WroteData {
		t.Error("could not write the data directory after sandboxing")
	}
	if res.LandlockApplied && res.ReadOutside {
		t.Error("read a file outside the allowed paths")
	}
	if res.SeccompApplied && !res.MountDenied {
		t.Error("mount not denied")
	}
}

type childResult struct {
	Report          string
	Probes          []Probe
	WroteData       bool
	ReadOutside     bool
	MountDenied     bool
	LandlockApplied bool
	SeccompApplied  bool
}

func childMain(dir string) {
	data := filepath.Join(dir, "data")
	_ = os.Mkdir(data, 0o700)
	outside := filepath.Join(dir, "outside.txt")
	_ = os.WriteFile(outside, []byte("secret"), 0o600)
	resultFile, err := os.Create(filepath.Join(dir, "result.json")) // opened before confinement
	if err != nil {
		os.Exit(3)
	}
	rep := Apply(Options{NoNewPrivs: true, DropCapabilities: true, Landlock: true, Seccomp: true,
		ReadWrite: []string{data}, ReadOnly: SystemReadOnlyPaths()})
	res := childResult{Report: rep.String(), Probes: Verify(rep, "/")}
	if l, ok := rep.Get("landlock"); ok && l.Status == Applied {
		res.LandlockApplied = true
	}
	if l, ok := rep.Get("seccomp"); ok && l.Status == Applied {
		res.SeccompApplied = true
	}
	res.WroteData = os.WriteFile(filepath.Join(data, "x"), []byte("ok"), 0o600) == nil &&
		os.Rename(filepath.Join(data, "x"), filepath.Join(data, "y")) == nil
	_, err = os.ReadFile(outside)
	res.ReadOutside = err == nil
	err = syscall.Mount("none", data, "tmpfs", 0, "")
	res.MountDenied = err == syscall.EPERM
	_ = json.NewEncoder(resultFile).Encode(res)
	resultFile.Close()
	if strings.Contains(res.Report, string(Failed)) {
		os.Exit(4)
	}
}

func TestFilterMPTCP(t *testing.T) {
	if auditArch == 0 {
		t.Skip("no seccomp table for this architecture")
	}
	if sysSocket != syscall.SYS_SOCKET {
		t.Fatalf("socket number %d != %d", sysSocket, syscall.SYS_SOCKET)
	}
	d := seccompData(sysSocket, auditArch, syscall.AF_INET)
	binary.LittleEndian.PutUint64(d[offArg2:], ipprotoMPTCP)
	if got := runBPF(t, buildFilter(), d); got != seccompRetErrno|uint32(syscall.EPROTONOSUPPORT) {
		t.Errorf("MPTCP: %#x", got)
	}
	binary.LittleEndian.PutUint64(d[offArg2:], syscall.IPPROTO_TCP)
	if got := runBPF(t, buildFilter(), d); got != seccompRetAllow {
		t.Errorf("TCP: %#x", got)
	}
}
