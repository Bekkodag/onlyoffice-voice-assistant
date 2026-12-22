package main

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework AVFoundation -framework Foundation
#import <AVFoundation/AVFoundation.h>
static int ovozMicAllowed(void) {
	switch ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio]) {
	case AVAuthorizationStatusAuthorized: return 1;
	case AVAuthorizationStatusNotDetermined: break;
	default: return 0;
	}
	__block int ok = 0;
	dispatch_semaphore_t s = dispatch_semaphore_create(0);
	[AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) {
		ok = granted;
		dispatch_semaphore_signal(s);
	}];
	dispatch_semaphore_wait(s, DISPATCH_TIME_FOREVER);
	return ok;
}
*/
import "C"

import (
	"encoding/xml"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func micAllowed() bool { return C.ovozMicAllowed() == 1 }

func prepareChild(*exec.Cmd) {}
func bindChild(*exec.Cmd)    {}

func agentFile() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Library", "LaunchAgents", "uz.bekkodag.ovoz-yordamchisi.plist")
}

func autostartEnabled() bool { _, err := os.Stat(agentFile()); return err == nil }

func setAutostart(on bool) error {
	if !on {
		return removeIfExists(agentFile())
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	// .app paketi "open" orqali ochiladi, shunda mikrofon ruxsati dasturning o'ziga tegishli bo'ladi.
	app := filepath.Dir(filepath.Dir(filepath.Dir(exe)))
	var path strings.Builder
	if err := xml.EscapeText(&path, []byte(app)); err != nil {
		return err
	}
	return writeFile(agentFile(), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>uz.bekkodag.ovoz-yordamchisi</string>
<key>ProgramArguments</key><array><string>/usr/bin/open</string><string>`+path.String()+`</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
`)
}
