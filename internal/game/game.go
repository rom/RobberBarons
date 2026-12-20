// Package game holds the facts about Robber Barons that the server and the
// browser client must agree on: languages, views, difficulties, level count
// and the score plausibility rules.
package game

// MaxLevel is the number of levels (bosses every 10, megaboss at 40).
const MaxLevel = 40

// Languages the client is translated into.
var Languages = []string{"en", "sv"}

// Views the client can render.
var Views = []string{"2d", "3d"}

// Difficulties from easiest to hardest.
var Difficulties = []string{"supereasy", "easy", "normal", "hard", "superhard", "insane"}

// difficultyMultiplier scales the plausible maximum score per level.
var difficultyMultiplier = map[string]float64{
	"supereasy": 0.5,
	"easy":      0.75,
	"normal":    1,
	"hard":      1.5,
	"superhard": 2,
	"insane":    3,
}

// MaxScorePerLevel is the most points a level can plausibly yield on the
// "normal" difficulty.
const MaxScorePerLevel = 25000

// MinSecondsPerLevel is the shortest plausible time to finish one level.
const MinSecondsPerLevel = 5

// ValidDifficulty reports whether d is one of Difficulties.
func ValidDifficulty(d string) bool {
	_, ok := difficultyMultiplier[d]
	return ok
}

// Multiplier returns the score multiplier of a difficulty (0 if unknown).
func Multiplier(d string) float64 { return difficultyMultiplier[d] }

// MaxScore returns the highest plausible score after reaching level on
// difficulty d.
func MaxScore(level int, d string) int64 {
	return int64(float64(level) * MaxScorePerLevel * Multiplier(d))
}

// Contains reports whether list holds s.
func Contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}
