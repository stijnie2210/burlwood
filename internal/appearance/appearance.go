package appearance

const (
	System = "system"
	Light  = "light"
	Dark   = "dark"
)

// Resolve gives the theme to draw: an explicit preference wins, anything else follows the system.
func Resolve(pref string, systemDark bool) string {
	switch pref {
	case Light, Dark:
		return pref
	}
	if systemDark {
		return Dark
	}
	return Light
}
