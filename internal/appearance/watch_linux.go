//go:build linux && !server

package appearance

import "github.com/godbus/dbus/v5"

// WatchSystem calls onChange when the desktop switches between light and dark. Wails reports this through
// events.Common.ThemeChanged elsewhere, but its GTK 4 build never fires that event on Linux.
func WatchSystem(onChange func()) {
	conn, err := dbus.ConnectSessionBus()
	if err != nil {
		return
	}
	if err := conn.AddMatchSignal(
		dbus.WithMatchObjectPath("/org/freedesktop/portal/desktop"),
		dbus.WithMatchInterface("org.freedesktop.portal.Settings"),
		dbus.WithMatchMember("SettingChanged"),
	); err != nil {
		conn.Close()
		return
	}
	signals := make(chan *dbus.Signal, 10)
	conn.Signal(signals)
	go func() {
		for s := range signals {
			if len(s.Body) < 2 {
				continue
			}
			namespace, _ := s.Body[0].(string)
			key, _ := s.Body[1].(string)
			if namespace == "org.freedesktop.appearance" && key == "color-scheme" {
				onChange()
			}
		}
	}()
}
