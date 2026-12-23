package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
)

// Config foydalanuvchining o'z papkasida, faqat o'ziga ochiq faylda saqlanadi.
type Config struct {
	Token     string `json:"token"`
	ModelPath string `json:"modelPath,omitempty"`
}

func dataDir() (string, error) {
	if d := os.Getenv("OVOZ_DATA"); d != "" {
		return d, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	switch runtime.GOOS {
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "OvozYordamchi"), nil
	case "windows":
		if d := os.Getenv("LOCALAPPDATA"); d != "" {
			return filepath.Join(d, "OvozYordamchi"), nil
		}
		return filepath.Join(home, "AppData", "Local", "OvozYordamchi"), nil
	}
	if d := os.Getenv("XDG_DATA_HOME"); d != "" {
		return filepath.Join(d, "ovozli-yordamchi"), nil
	}
	return filepath.Join(home, ".local", "share", "ovozli-yordamchi"), nil
}

func loadConfig(dir string) (Config, error) {
	var c Config
	file := filepath.Join(dir, "config.json")
	if data, err := os.ReadFile(file); err == nil && json.Unmarshal(data, &c) == nil && len(c.Token) >= 32 {
		if c.ModelPath != "" {
			if _, err := os.Stat(c.ModelPath); err != nil {
				c.ModelPath = ""
			}
		}
		return c, nil
	}
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return c, err
	}
	c = Config{Token: hex.EncodeToString(b)}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return c, err
	}
	data, _ := json.MarshalIndent(c, "", "  ")
	return c, os.WriteFile(file, data, 0o600)
}
