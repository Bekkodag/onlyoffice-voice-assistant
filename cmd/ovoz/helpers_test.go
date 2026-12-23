package main

import (
	"testing"
	"time"
)

var modTime = time.Unix(1, 0)

func waitReady(t *testing.T, e *Engine) {
	t.Helper()
	for range 600 {
		switch state, _, _ := e.Status(); state {
		case "ready":
			return
		case "failed":
			t.Fatal("nutq modeli ishga tushmadi")
		}
		time.Sleep(200 * time.Millisecond)
	}
	t.Fatal("nutq modeli 2 daqiqada tayyor bo'lmadi")
}
