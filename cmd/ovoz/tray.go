package main

import (
	_ "embed"
	"fmt"
	"runtime"
	"time"

	"fyne.io/systray"
)

//go:embed icons/tray.png
var iconPNG []byte

//go:embed icons/tray.ico
var iconICO []byte

var engineLabels = map[string]string{
	"ready": "Tayyor", "loading": "Nutq modeli ochilmoqda…", "failed": "Nutq modeli ishlamadi. Dasturni qayta oching",
	"no_network": "Internet yo'q, model yuklanmadi",
}

func runTray(s *Server, token string, stop func()) {
	systray.Run(func() {
		switch runtime.GOOS {
		case "windows":
			systray.SetIcon(iconICO)
		case "darwin":
			systray.SetTemplateIcon(iconPNG, iconPNG)
		default:
			systray.SetIcon(iconPNG)
		}
		systray.SetTooltip("Ovoz yordamchisi")
		status := systray.AddMenuItem("Ishga tushmoqda…", "")
		status.Disable()
		systray.AddSeparator()
		plugin := systray.AddMenuItem("Panelni ONLYOFFICE'ga o'rnatish", "")
		auto := systray.AddMenuItemCheckbox("Kompyuter yonganda ochilsin", "", autostartEnabled())
		systray.AddSeparator()
		quit := systray.AddMenuItem("Chiqish", "")

		tick := time.NewTicker(time.Second)
		for {
			select {
			case <-tick.C:
				state, done, total := s.engine.Status()
				label := engineLabels[state]
				if state == "downloading" {
					label = fmt.Sprintf("Nutq modeli yuklanmoqda: %d / %d MB", done/1e6, total/1e6)
				}
				if rec, _, _ := s.rec.Status(); rec {
					label = "Yozilmoqda"
				}
				status.SetTitle(label)
				if on := autostartEnabled(); on != auto.Checked() {
					if on {
						auto.Check()
					} else {
						auto.Uncheck()
					}
				}
			case <-plugin.ClickedCh:
				if err := installPlugins(token); err != nil {
					plugin.SetTitle("Avval ONLYOFFICE'ni o'rnatib, bir marta oching")
				} else {
					plugin.SetTitle("Panel o'rnatildi. ONLYOFFICE'ni qayta oching")
				}
			case <-auto.ClickedCh:
				_ = setAutostart(!autostartEnabled())
			case <-quit.ClickedCh:
				systray.Quit()
				return
			}
		}
	}, stop)
}
