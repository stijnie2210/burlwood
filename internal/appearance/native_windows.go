//go:build windows && !server

package appearance

import "unsafe"

// Wails paints the Windows menu bar itself and only themes it when the window is created (WindowsWindow.Theme);
// changing the title bar afterwards leaves a dark menu bar with dark text. So an explicit choice reaches the title
// bar and menus at the next launch, while under System Wails follows the OS by itself.
func ApplyToWindow(unsafe.Pointer, string, bool) {}
