//go:build !linux || server

package appearance

// WatchSystem is only needed on Linux; elsewhere events.Common.ThemeChanged reports the switch.
func WatchSystem(func()) {}
