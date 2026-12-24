package scores

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// maxCombining is the most combining marks kept after one base character,
// enough for any real script and too few for "Zalgo" text.
const maxCombining = 3

// CleanText makes user supplied text safe to show to other players:
// invalid UTF-8, control, format (zero-width, bidi overrides), private use
// and surrogate code points are removed, any run of whitespace becomes one
// space, long runs of combining marks are cut and the result is trimmed.
func CleanText(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	space := false
	combining := 0
	for _, r := range s {
		switch {
		case r == utf8.RuneError:
			continue
		case unicode.IsSpace(r) || unicode.In(r, unicode.Zl, unicode.Zp):
			space = b.Len() > 0
			continue
		case unicode.In(r, unicode.Cc, unicode.Cf, unicode.Co, unicode.Cs) || !unicode.IsPrint(r) || invisible(r):
			continue
		case unicode.In(r, unicode.Mn, unicode.Me):
			if combining >= maxCombining || b.Len() == 0 || space {
				continue
			}
			combining++
		default:
			combining = 0
		}
		if space {
			b.WriteByte(' ')
			space = false
			combining = 0
		}
		b.WriteRune(r)
	}
	return b.String()
}

// invisible reports letters and symbols that render as blank space and are
// popular for faking empty or look-alike names.
func invisible(r rune) bool {
	switch r {
	case 0x115F, 0x1160, 0x3164, 0xFFA0, 0x2800, 0x180E:
		return true
	}
	return false
}
