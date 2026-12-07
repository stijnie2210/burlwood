//go:build linux && cgo && !server && !gtk3

package appearance

/*
#cgo pkg-config: gtk4
#include <gtk/gtk.h>

// GtkInterfaceColorScheme (GTK 4.20+): DEFAULT = 1, DARK = 2, LIGHT = 3. Looked up at runtime, not with
// GTK_CHECK_VERSION: the release builds on older GTK headers than many users run. An explicit choice also sets
// prefer-dark, which some desktops' themes still follow; System leaves it alone so GTK follows the desktop.
static void setColorScheme(int scheme) {
	GtkSettings *settings = gtk_settings_get_default();
	if (settings == NULL) {
		return;
	}
	if (g_object_class_find_property(G_OBJECT_GET_CLASS(settings), "gtk-interface-color-scheme") != NULL) {
		int value = 1;
		if (scheme == 1) {
			value = 3;
		} else if (scheme == 2) {
			value = 2;
		}
		g_object_set(settings, "gtk-interface-color-scheme", value, NULL);
	}
	if (scheme != 0) {
		g_object_set(settings, "gtk-application-prefer-dark-theme", scheme == 2, NULL);
	}
}
*/
import "C"

import "unsafe"

// ApplyToWindow must run on the main thread. GTK draws the title bar and menu bar. Measured on GTK 4.22 under
// COSMIC: under System they follow the desktop, but an explicit choice against the desktop's theme doesn't
// reach them, at launch or later; Settings says so.
func ApplyToWindow(_ unsafe.Pointer, pref string, _ bool) {
	scheme := 0
	switch pref {
	case Light:
		scheme = 1
	case Dark:
		scheme = 2
	}
	C.setColorScheme(C.int(scheme))
}
