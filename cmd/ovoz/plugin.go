package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"

	assets "github.com/Bekkodag/onlyoffice-voice-assistant"
)

const pluginGUID = "{8F3C2A61-6E0D-4B7A-9C55-2D41B0E7A913}"

// pluginRoots ONLYOFFICE foydalanuvchi plaginlarini saqlaydigan mavjud papkalarni qaytaradi.
func pluginRoots() []string {
	home, _ := os.UserHomeDir()
	var data []string
	switch runtime.GOOS {
	case "darwin":
		data = []string{filepath.Join(home, "Library", "Application Support", "asc.onlyoffice.ONLYOFFICE", "data")}
	case "windows":
		data = []string{filepath.Join(os.Getenv("LOCALAPPDATA"), "ONLYOFFICE", "DesktopEditors", "data")}
	default:
		share := os.Getenv("XDG_DATA_HOME")
		if share == "" {
			share = filepath.Join(home, ".local", "share")
		}
		data = []string{
			filepath.Join(share, "onlyoffice", "desktopeditors"),
			filepath.Join(home, ".var", "app", "org.onlyoffice.desktopeditors", "data", "onlyoffice", "desktopeditors"),
			filepath.Join(home, "snap", "onlyoffice-desktopeditors", "current", ".local", "share", "onlyoffice", "desktopeditors"),
		}
	}
	var roots []string
	for _, d := range data {
		if st, err := os.Stat(d); err == nil && st.IsDir() {
			roots = append(roots, filepath.Join(d, "sdkjs-plugins"))
		}
	}
	return roots
}

// installPlugin panelni o'rnatadi yoki yangilaydi. Faqat o'z papkasiga yozadi.
// Ulanish kodi panel ichiga yoziladi, foydalanuvchi uni ko'chirib yurmaydi.
func installPlugin(root, token string) error {
	dir := filepath.Join(root, pluginGUID)
	quoted, _ := json.Marshal(token)
	pairing := []byte("window.OVOZ_PAIRING = " + string(quoted) + ";\n")
	return fs.WalkDir(assets.Plugin, "plugin", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel("plugin", filepath.FromSlash(path))
		target := filepath.Join(dir, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		data, err := assets.Plugin.ReadFile(path)
		if err != nil {
			return err
		}
		mode := os.FileMode(0o644)
		if path == "plugin/scripts/pairing.js" {
			data, mode = pairing, 0o600
		}
		if old, err := os.ReadFile(target); err == nil && bytes.Equal(old, data) {
			return nil
		}
		return os.WriteFile(target, data, mode)
	})
}

func installPlugins(token string) error {
	roots := pluginRoots()
	if len(roots) == 0 {
		return errors.New("ONLYOFFICE papkasi topilmadi: avval ONLYOFFICE'ni o'rnatib, bir marta oching")
	}
	var errs []error
	for _, r := range roots {
		errs = append(errs, installPlugin(r, token))
	}
	return errors.Join(errs...)
}
