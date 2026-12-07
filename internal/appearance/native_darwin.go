//go:build darwin && cgo && !server

package appearance

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework AppKit
#import <AppKit/AppKit.h>
#include <stdlib.h>

static void setWindowAppearance(void *window, const char *name) {
	NSAppearance *appearance = nil;
	if (name != NULL) {
		appearance = [NSAppearance appearanceNamed:[NSString stringWithUTF8String:name]];
	}
	[(NSWindow *)window setAppearance:appearance];
}
*/
import "C"

import "unsafe"

// ApplyToWindow must run on the main thread. A nil appearance follows the system; it also picks the
// sidebar's vibrancy material, which is why the window can't stay dark under a light theme.
func ApplyToWindow(window unsafe.Pointer, pref string, _ bool) {
	if window == nil {
		return
	}
	var name *C.char
	switch pref {
	case Light:
		name = C.CString("NSAppearanceNameAqua")
	case Dark:
		name = C.CString("NSAppearanceNameDarkAqua")
	}
	if name != nil {
		defer C.free(unsafe.Pointer(name))
	}
	C.setWindowAppearance(window, name)
}
