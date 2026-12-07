package repo

import (
	"os"
	"path/filepath"
	"sync"
)

var (
	configDirOnce sync.Once
	configDir     string
	configDirErr  error
)

func configPath(name string) (string, error) {
	configDirOnce.Do(func() {
		base, err := os.UserConfigDir()
		if err != nil {
			configDirErr = err
			return
		}
		configDir = filepath.Join(base, "burlwood")
		migrateConfigDir(filepath.Join(base, "gitgood"), configDir)
	})
	if configDirErr != nil {
		return "", configDirErr
	}
	return filepath.Join(configDir, name), nil
}

// The app was called gitgood before; moving its folder keeps recent repos, prefs and open tabs.
func migrateConfigDir(oldDir, newDir string) {
	if _, err := os.Stat(newDir); !os.IsNotExist(err) {
		return
	}
	_ = os.Rename(oldDir, newDir)
}

// writeFileAtomic replaces path in one step, so a reader (or a crash) never sees a half-written file: Settings
// saves prefs.json on every change.
func writeFileAtomic(path string, data []byte, perm os.FileMode) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Chmod(tmp.Name(), perm); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
