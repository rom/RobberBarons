// Package scores keeps the Robber Barons hall of fame: validated score
// submissions per difficulty, persisted atomically to <dataDir>/scores.json.
package scores

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/rom/robberbarons/internal/game"
)

// FileName is the name of the score file inside the data directory.
const FileName = "scores.json"

// Limits of the text fields (in characters, after cleaning).
const (
	MaxNameLen = 16
	MaxGangLen = 24
	// TopN is the length of the visible top list.
	TopN = 10
	// All selects every difficulty in Top.
	All = "all"
)

// Entry is one stored score.
type Entry struct {
	Name       string    `json:"name"`
	Score      int64     `json:"score"`
	Level      int       `json:"level"`
	Difficulty string    `json:"difficulty"`
	XP         int64     `json:"xp"`
	Gang       string    `json:"gang"`
	Duration   int64     `json:"duration"`
	Date       time.Time `json:"date"`
}

// Submission is what the client sends when a round is over.
type Submission struct {
	Name       string  `json:"name"`
	Score      int64   `json:"score"`
	Level      int     `json:"level"`
	Difficulty string  `json:"difficulty"`
	XP         int64   `json:"xp"`
	Gang       string  `json:"gang"`
	Duration   float64 `json:"duration"` // seconds played
}

// ValidationError explains why a submission was refused.
type ValidationError struct {
	Field string `json:"field"`
	Msg   string `json:"error"`
}

func (e *ValidationError) Error() string { return e.Field + ": " + e.Msg }

func invalid(field, format string, a ...any) error {
	return &ValidationError{Field: field, Msg: fmt.Sprintf(format, a...)}
}

// Validate cleans the text fields and checks the submission. It returns the
// entry to store.
func Validate(s Submission, now time.Time) (Entry, error) {
	e := Entry{
		Name:       CleanText(s.Name),
		Gang:       CleanText(s.Gang),
		Score:      s.Score,
		Level:      s.Level,
		Difficulty: s.Difficulty,
		XP:         s.XP,
		Date:       now.UTC().Truncate(time.Second),
	}
	switch n := utf8.RuneCountInString(e.Name); {
	case n == 0:
		return e, invalid("name", "name is empty")
	case n > MaxNameLen:
		return e, invalid("name", "name is longer than %d characters", MaxNameLen)
	}
	if utf8.RuneCountInString(e.Gang) > MaxGangLen {
		return e, invalid("gang", "gang name is longer than %d characters", MaxGangLen)
	}
	if !game.ValidDifficulty(e.Difficulty) {
		return e, invalid("difficulty", "unknown difficulty %q", e.Difficulty)
	}
	if e.Level < 1 || e.Level > game.MaxLevel {
		return e, invalid("level", "level must be between 1 and %d", game.MaxLevel)
	}
	if e.Score < 0 {
		return e, invalid("score", "score must not be negative")
	}
	if limit := game.MaxScore(e.Level, e.Difficulty); e.Score > limit {
		return e, invalid("score", "score %d is not plausible for level %d on %s (max %d)", e.Score, e.Level, e.Difficulty, limit)
	}
	if e.XP < 0 || e.XP > math.MaxInt32 {
		return e, invalid("xp", "xp out of range")
	}
	if math.IsNaN(s.Duration) || math.IsInf(s.Duration, 0) || s.Duration < float64(e.Level*game.MinSecondsPerLevel) {
		return e, invalid("duration", "a round reaching level %d takes at least %d seconds", e.Level, e.Level*game.MinSecondsPerLevel)
	}
	if s.Duration > 7*24*3600 {
		return e, invalid("duration", "duration out of range")
	}
	e.Duration = int64(s.Duration)
	return e, nil
}

// less orders by score (high first), then date (early first), then name.
func less(a, b Entry) bool {
	if a.Score != b.Score {
		return a.Score > b.Score
	}
	if !a.Date.Equal(b.Date) {
		return a.Date.Before(b.Date)
	}
	return a.Name < b.Name
}

// Store holds the scores of every difficulty. It is safe for concurrent use.
type Store struct {
	mu     sync.Mutex
	path   string
	keep   int
	byDiff map[string][]Entry
	now    func() time.Time
}

type fileFormat struct {
	Version int                `json:"version"`
	Scores  map[string][]Entry `json:"scores"`
}

// Open loads <dir>/scores.json (missing is fine). A corrupt file is moved
// aside as scores.json.corrupt-<unix time> and the store starts empty.
// keep is the number of entries kept per difficulty.
func Open(dir string, keep int, log *slog.Logger) (*Store, error) {
	if keep < TopN {
		keep = TopN
	}
	s := &Store{path: filepath.Join(dir, FileName), keep: keep, byDiff: map[string][]Entry{}, now: time.Now}
	data, err := os.ReadFile(s.path)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return s, nil
	case err != nil:
		return nil, fmt.Errorf("read scores: %w", err)
	}
	var f fileFormat
	if err := json.Unmarshal(data, &f); err != nil {
		aside := fmt.Sprintf("%s.corrupt-%d", s.path, time.Now().Unix())
		if rerr := os.Rename(s.path, aside); rerr != nil {
			return nil, fmt.Errorf("scores file %s is corrupt (%v) and cannot be moved aside: %w", s.path, err, rerr)
		}
		if log != nil {
			log.Warn("score file was corrupt, starting with an empty hall of fame", "error", err, "movedTo", aside)
		}
		return s, nil
	}
	for d, list := range f.Scores {
		if !game.ValidDifficulty(d) {
			continue
		}
		sort.SliceStable(list, func(i, j int) bool { return less(list[i], list[j]) })
		if len(list) > keep {
			list = list[:keep]
		}
		s.byDiff[d] = list
	}
	return s, nil
}

// SetClock replaces time.Now (tests).
func (s *Store) SetClock(now func() time.Time) { s.now = now }

// Top returns up to limit best entries of difficulty d, or of all
// difficulties merged when d is All.
func (s *Store) Top(d string, limit int) []Entry {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.topLocked(d, limit)
}

func (s *Store) topLocked(d string, limit int) []Entry {
	var out []Entry
	if d == All {
		for _, list := range s.byDiff {
			out = append(out, list...)
		}
		sort.SliceStable(out, func(i, j int) bool { return less(out[i], out[j]) })
	} else {
		out = append(out, s.byDiff[d]...)
	}
	if limit >= 0 && len(out) > limit {
		out = out[:limit]
	}
	if out == nil {
		out = []Entry{}
	}
	return out
}

// Submit validates and stores a submission. rank is the 1-based place in
// the top list of its difficulty, or 0 when it did not make the top 10.
// top is the new top 10 of that difficulty.
func (s *Store) Submit(sub Submission) (rank int, top []Entry, err error) {
	e, err := Validate(sub, s.now())
	if err != nil {
		return 0, nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	old := s.byDiff[e.Difficulty]
	pos := sort.Search(len(old), func(i int) bool { return less(e, old[i]) })
	list := make([]Entry, 0, len(old)+1)
	list = append(list, old[:pos]...)
	list = append(list, e)
	list = append(list, old[pos:]...)
	if len(list) > s.keep {
		list = list[:s.keep]
	}
	if pos < TopN {
		rank = pos + 1
	}
	if pos >= s.keep {
		// Not good enough to be kept at all: nothing changes on disk.
		return 0, s.topLocked(e.Difficulty, TopN), nil
	}
	s.byDiff[e.Difficulty] = list
	if err := s.saveLocked(); err != nil {
		s.byDiff[e.Difficulty] = old
		return 0, nil, err
	}
	return rank, s.topLocked(e.Difficulty, TopN), nil
}

// saveLocked writes the file atomically: temp file, fsync, rename, fsync dir.
func (s *Store) saveLocked() error {
	data, err := json.MarshalIndent(fileFormat{Version: 1, Scores: s.byDiff}, "", " ")
	if err != nil {
		return err
	}
	dir := filepath.Dir(s.path)
	tmp, err := os.CreateTemp(dir, ".scores-*.tmp")
	if err != nil {
		return fmt.Errorf("save scores: %w", err)
	}
	name := tmp.Name()
	defer os.Remove(name) // no-op after a successful rename
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return fmt.Errorf("save scores: %w", err)
	}
	if _, err := tmp.Write(append(data, '\n')); err != nil {
		tmp.Close()
		return fmt.Errorf("save scores: %w", err)
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return fmt.Errorf("save scores: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("save scores: %w", err)
	}
	if err := os.Rename(name, s.path); err != nil {
		return fmt.Errorf("save scores: %w", err)
	}
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		d.Close()
	}
	return nil
}
