package main

import (
	"os"
	"os/exec"
	"path/filepath"
)

func micAllowed() bool { return true }

func prepareChild(*exec.Cmd) {}
func bindChild(*exec.Cmd)    {}

func autostartFile() string {
	dir, _ := os.UserConfigDir()
	return filepath.Join(dir, "autostart", "ovozli-yordamchi.desktop")
}

func autostartEnabled() bool { _, err := os.Stat(autostartFile()); return err == nil }

func setAutostart(on bool) error {
	if !on {
		return removeIfExists(autostartFile())
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	return writeFile(autostartFile(), "[Desktop Entry]\nType=Application\nName=Ovoz yordamchisi\nExec=\""+exe+"\"\nTerminal=false\n")
}
