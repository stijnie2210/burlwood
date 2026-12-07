//go:build linux && cgo && !server && !gtk3

package appearance

/*
#cgo pkg-config: gtk4
#include <gtk/gtk.h>

static void setColorScheme(int scheme, gboolean dark) {
	GtkSettings *settings = gtk_settings_get_default();
	if (settings == NULL) {
		return;
	}
#if GTK_CHECK_VERSION(4, 20, 0)
	GtkInterfaceColorScheme value = GTK_INTERFACE_COLOR_SCHEME_DEFAULT;
	if (scheme == 1) {
		value = GTK_INTERFACE_COLOR_SCHEME_LIGHT;
	} else if (scheme == 2) {
		value = GTK_INTERFACE_COLOR_SCHEME_DARK;
	}
	g_object_set(settings, "gtk-interface-color-scheme", value, NULL);
#else
	g_object_set(settings, "gtk-application-prefer-dark-theme", dark, NULL);
#endif
}
*/
import "C"

import "unsafe"

// ApplyToWindow must run on the main thread. GTK draws the title bar and menu bar. From GTK 4.20 they follow
// gtk-interface-color-scheme: System leaves it at DEFAULT, where GTK follows the desktop by itself, because once
// set to DARK it doesn't go back to light while the app runs. Not prefer-dark as well: once TRUE, it stays dark.
func ApplyToWindow(_ unsafe.Pointer, pref string, dark bool) {
	scheme := 0
	switch pref {
	case Light:
		scheme = 1
	case Dark:
		scheme = 2
	}
	var d C.gboolean
	if dark {
		d = 1
	}
	C.setColorScheme(C.int(scheme), d)
}
