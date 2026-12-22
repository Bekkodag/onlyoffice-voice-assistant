// Ovoz yordamchisi: mikrofondan yozadi, shu kompyuterda matnga aylantiradi va
// natijani faqat 127.0.0.1 orqali, ulanish kodi bilan ONLYOFFICE paneliga beradi.
package main

import (
	"context"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

var version = "dev"

func main() {
	headless := flag.Bool("headless", false, "menyu belgisisiz ishlash")
	transcribe := flag.String("transcribe", "", "16 kHz mono WAV faylni matnga aylantirib chiqish")
	flag.Parse()

	dir, err := dataDir()
	if err != nil {
		fatal(err)
	}
	cfg, err := loadConfig(dir)
	if err != nil {
		fatal(err)
	}
	engine := &Engine{dir: dir, modelPath: cfg.ModelPath, state: "loading"}

	if *transcribe != "" {
		data, err := os.ReadFile(*transcribe)
		if err != nil {
			fatal(err)
		}
		samples, err := decodeWAV(data)
		if err != nil {
			fatal(err)
		}
		go engine.Run()
		defer engine.Stop()
		for state := ""; state != "ready"; time.Sleep(200 * time.Millisecond) {
			if state, _, _ = engine.Status(); state == "failed" {
				fatal("nutq modeli ishlamadi")
			}
		}
		text, err := engine.Transcribe(context.Background(), samples, func(d, t int) { fmt.Fprintf(os.Stderr, "%d/%d\n", d, t) })
		if err != nil {
			engine.Stop()
			fatal(err)
		}
		fmt.Println(text)
		return
	}

	listener, err := net.Listen("tcp", apiAddr)
	if err != nil {
		// Dastur allaqachon ochiq: ikkinchi nusxa kerak emas.
		fmt.Fprintln(os.Stderr, "Dastur allaqachon ishlayapti yoki port band:", err)
		return
	}
	if err := installPlugins(cfg.Token); err != nil {
		fmt.Fprintln(os.Stderr, "Panel:", err)
	}
	server := &Server{token: cfg.Token, rec: &Recorder{}, engine: engine}
	go engine.Run()
	go func() { _ = http.Serve(listener, server.Handler()) }()

	stop := func() {
		server.rec.Stop()
		engine.Stop()
	}
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
	if *headless {
		<-signals
		stop()
		return
	}
	go func() { <-signals; stop(); os.Exit(0) }()
	go micAllowed() // macOS ruxsat oynasini dastur ochilishi bilan ko'rsatadi
	runTray(server, cfg.Token, stop)
}

func fatal(v any) {
	fmt.Fprintln(os.Stderr, "XATO:", v)
	os.Exit(1)
}
