package appearance

import "testing"

func TestResolve(t *testing.T) {
	cases := []struct {
		pref       string
		systemDark bool
		want       string
	}{
		{System, true, Dark},
		{System, false, Light},
		{"", true, Dark},
		{"", false, Light},
		{"sepia", false, Light},
		{Light, true, Light},
		{Dark, false, Dark},
	}
	for _, c := range cases {
		if got := Resolve(c.pref, c.systemDark); got != c.want {
			t.Errorf("Resolve(%q, %v) = %q, want %q", c.pref, c.systemDark, got, c.want)
		}
	}
}
