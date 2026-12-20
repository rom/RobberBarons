package scores

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func sub(name string, score int64, level int, diff string) Submission {
	return Submission{Name: name, Score: score, Level: level, Difficulty: diff, XP: 10, Gang: "The Dusters", Duration: float64(level * 60)}
}

func TestCleanText(t *testing.T) {
	cases := map[string]string{
		"  Jesse   James ":                "Jesse James",
		"Billy\tthe\nKid":                 "Billy the Kid",
		"Evil\u202eBob":                   "EvilBob",
		"zero\u200bwidth":                 "zerowidth",
		"bell\x07":                        "bell",
		"\u3164":                          "",
		"Åsa Öberg":                       "Åsa Öberg",
		"e\u0301\u0301\u0301\u0301\u0301": "e\u0301\u0301\u0301",
		"\u0301leading":                   "leading",
		"bad\xffutf8":                     "badutf8",
		"🤠 Cowpoke":                       "🤠 Cowpoke",
		"line\u2028sep":                   "line sep",
	}
	for in, want := range cases {
		if got := CleanText(in); got != want {
			t.Errorf("CleanText(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestValidate(t *testing.T) {
	now := time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)
	ok := []Submission{
		sub("Jesse", 0, 1, "normal"),
		sub("Jesse", 25000, 1, "normal"),
		sub("Jesse", 3*25000*40, 40, "insane"),
		sub("1234567890123456", 1, 1, "supereasy"),
	}
	for _, s := range ok {
		if _, err := Validate(s, now); err != nil {
			t.Errorf("%+v refused: %v", s, err)
		}
	}
	bad := map[string]Submission{
		"name":       sub("   ", 1, 1, "normal"),
		"name2":      sub("12345678901234567", 1, 1, "normal"),
		"difficulty": sub("a", 1, 1, "medium"),
		"level":      sub("a", 1, 0, "normal"),
		"level2":     sub("a", 1, 41, "normal"),
		"score":      sub("a", -1, 1, "normal"),
		"score2":     sub("a", 12501, 1, "supereasy"),
		"gang":       {Name: "a", Level: 1, Difficulty: "easy", Duration: 10, Gang: strings.Repeat("g", 25)},
		"duration":   {Name: "a", Level: 10, Difficulty: "easy", Duration: 49},
		"xp":         {Name: "a", Level: 1, Difficulty: "easy", Duration: 10, XP: -5},
	}
	for name, s := range bad {
		_, err := Validate(s, now)
		var ve *ValidationError
		if !errors.As(err, &ve) {
			t.Errorf("%s: accepted %+v", name, s)
			continue
		}
		if !strings.HasPrefix(name, ve.Field) {
			t.Errorf("%s: wrong field %q", name, ve.Field)
		}
	}
}

func TestSubmitSortPersist(t *testing.T) {
	dir := t.TempDir()
	st, err := Open(dir, 12, nil)
	if err != nil {
		t.Fatal(err)
	}
	clock := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	st.SetClock(func() time.Time { clock = clock.Add(time.Minute); return clock })

	rank, top, err := st.Submit(sub("A", 1000, 2, "normal"))
	if err != nil || rank != 1 || len(top) != 1 {
		t.Fatalf("rank %d top %v err %v", rank, top, err)
	}
	rank, _, _ = st.Submit(sub("B", 2000, 2, "normal"))
	if rank != 1 {
		t.Errorf("B rank %d", rank)
	}
	rank, _, _ = st.Submit(sub("C", 1000, 2, "normal")) // tie with A, later date
	if rank != 3 {
		t.Errorf("C rank %d", rank)
	}
	_, _, _ = st.Submit(sub("H", 5000, 3, "hard"))
	for i := 0; i < 10; i++ {
		_, _, _ = st.Submit(sub("Z", 5000, 3, "normal"))
	}
	rank, top, err = st.Submit(sub("Low", 1, 1, "normal"))
	if err != nil || rank != 0 || len(top) != TopN {
		t.Fatalf("low: rank %d len %d err %v", rank, len(top), err)
	}
	// 14 normal submissions, 12 kept: "Low" (rank 14) is dropped.
	got := st.Top("normal", 100)
	if len(got) != 12 {
		t.Fatalf("kept %d", len(got))
	}
	if got[10].Name != "B" || got[11].Name != "A" {
		t.Errorf("order: %v %v", got[10].Name, got[11].Name)
	}
	all := st.Top(All, 50)
	if len(all) != 13 || all[0].Name != "H" {
		t.Errorf("all: %d first %s", len(all), all[0].Name)
	}

	st2, err := Open(dir, 12, nil)
	if err != nil {
		t.Fatal(err)
	}
	again := st2.Top("normal", 100)
	if len(again) != 12 || again[11].Name != "A" || !again[11].Date.Equal(got[11].Date) {
		t.Errorf("reloaded differs: %+v", again[11])
	}
	if fi, err := os.Stat(filepath.Join(dir, FileName)); err != nil || fi.Mode().Perm() != 0o600 {
		t.Errorf("file mode: %v %v", fi, err)
	}
	if m, _ := filepath.Glob(filepath.Join(dir, ".scores-*")); len(m) != 0 {
		t.Errorf("temp files left: %v", m)
	}
}

func TestEmptyTopIsNotNil(t *testing.T) {
	st, _ := Open(t.TempDir(), 100, nil)
	if got := st.Top("normal", 10); got == nil || len(got) != 0 {
		t.Errorf("%v", got)
	}
}

func TestCorruptFileMovedAside(t *testing.T) {
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, FileName), []byte("{nope"), 0o600)
	st, err := Open(dir, 100, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(st.Top(All, 10)) != 0 {
		t.Error("not empty")
	}
	if m, _ := filepath.Glob(filepath.Join(dir, FileName+".corrupt-*")); len(m) != 1 {
		t.Errorf("not moved aside: %v", m)
	}
}

func TestConcurrentSubmit(t *testing.T) {
	st, _ := Open(t.TempDir(), 100, nil)
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			if _, _, err := st.Submit(sub("P", int64(i*100), 1, "easy")); err != nil {
				t.Error(err)
			}
		}(i)
	}
	wg.Wait()
	if n := len(st.Top("easy", 100)); n != 20 {
		t.Errorf("stored %d", n)
	}
}
