//go:build !windows && (server || !(cgo && (darwin || (linux && !gtk3))))

package appearance

import "unsafe"

func ApplyToWindow(unsafe.Pointer, string, bool) {}
