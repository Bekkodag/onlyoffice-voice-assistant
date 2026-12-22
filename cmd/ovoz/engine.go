package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	modelURL    = "https://github.com/Bekkodag/onlyoffice-voice-assistant/releases/download/model-1/ggml-rubaistt-v2-medium-q5_0.bin"
	modelSHA256 = "609078e98bb4f879ce45099b9c2af8ce92cf7d4ccc9b10fc58d4db6d7a9c79ec"
)

type codeError string

func (e codeError) Error() string { return string(e) }

// Engine nutq modelini yuklab oladi va whisper.cpp serverini shu kompyuterda ishga tushiradi.
type Engine struct {
	dir, modelPath string

	mu    sync.Mutex
	state string // downloading, loading, ready, no_network, failed
	done  int64
	total int64
	cmd   *exec.Cmd
	url   string
	quit  bool
}

func (e *Engine) Status() (state string, done, total int64) {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.state, e.done, e.total
}

func (e *Engine) set(state string) {
	e.mu.Lock()
	e.state = state
	e.mu.Unlock()
}

func (e *Engine) Run() {
	path := e.modelPath
	if path == "" {
		path = filepath.Join(e.dir, "model.bin")
	}
	if _, err := os.Stat(path); err != nil {
		for try := 0; ; try++ {
			e.set("downloading")
			if err = e.download(path); err == nil {
				break
			}
			fmt.Fprintln(os.Stderr, "model:", err)
			e.set("no_network")
			time.Sleep(time.Duration(min(5*(try+1), 60)) * time.Second)
		}
	}
	for crashes := 0; crashes < 3; crashes++ {
		e.set("loading")
		err := e.serve(path)
		e.mu.Lock()
		quit := e.quit
		e.mu.Unlock()
		if quit {
			return
		}
		fmt.Fprintln(os.Stderr, "whisper-server:", err)
	}
	e.set("failed")
}

// download uzilib qolgan joyidan davom etadi va faylni faqat nazorat summasi mos kelsa qabul qiladi.
func (e *Engine) download(path string) error {
	part := path + ".part"
	f, err := os.OpenFile(part, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	sum := sha256.New()
	have, err := io.Copy(sum, f)
	if err != nil {
		return err
	}
	req, _ := http.NewRequest("GET", modelURL, nil)
	if have > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", have))
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case http.StatusPartialContent:
	case http.StatusOK:
		have = 0
		sum.Reset()
		if err := f.Truncate(0); err != nil {
			return err
		}
		if _, err := f.Seek(0, io.SeekStart); err != nil {
			return err
		}
	case http.StatusRequestedRangeNotSatisfiable: // oldingi safar to'liq yuklangan
	default:
		return fmt.Errorf("server javobi: %s", resp.Status)
	}
	if resp.StatusCode != http.StatusRequestedRangeNotSatisfiable {
		e.mu.Lock()
		e.done, e.total = have, have+max(resp.ContentLength, 0)
		e.mu.Unlock()
		if _, err := io.Copy(io.MultiWriter(f, sum, counter{e}), resp.Body); err != nil {
			return err
		}
	}
	if got := hex.EncodeToString(sum.Sum(nil)); got != modelSHA256 {
		f.Close()
		os.Remove(part)
		return fmt.Errorf("model fayli buzilgan (sha256 %s)", got)
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(part, path)
}

type counter struct{ e *Engine }

func (c counter) Write(p []byte) (int, error) {
	c.e.mu.Lock()
	c.e.done += int64(len(p))
	c.e.mu.Unlock()
	return len(p), nil
}

func enginePath() (string, error) {
	if p := os.Getenv("OVOZ_ENGINE"); p != "" {
		return p, nil
	}
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if exe, err = filepath.EvalSymlinks(exe); err != nil {
		return "", err
	}
	name := "ovoz-engine"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return filepath.Join(filepath.Dir(exe), name), nil
}

func (e *Engine) serve(model string) error {
	bin, err := enginePath()
	if err != nil {
		return err
	}
	// Har safar tasodifiy port: whisper-serverning o'zida kod tekshiruvi yo'q.
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	port := l.Addr().(*net.TCPAddr).Port
	l.Close()

	threads := max(2, min(8, runtime.NumCPU()/2))
	cmd := exec.Command(bin, "-m", model, "-l", "uz", "-t", strconv.Itoa(threads), "--host", "127.0.0.1", "--port", strconv.Itoa(port))
	prepareChild(cmd)
	var log tail
	cmd.Stdout, cmd.Stderr = &log, &log
	if err := cmd.Start(); err != nil {
		return err
	}
	bindChild(cmd)
	exited := make(chan error, 1)
	go func() { exited <- cmd.Wait() }()

	e.mu.Lock()
	e.cmd, e.url = cmd, fmt.Sprintf("http://127.0.0.1:%d", port)
	quit := e.quit
	e.mu.Unlock()
	if quit {
		_ = cmd.Process.Kill()
	}

	client := http.Client{Timeout: 2 * time.Second}
	tick := time.NewTicker(300 * time.Millisecond)
	defer tick.Stop()
	for ready := false; ; {
		select {
		case err := <-exited:
			return fmt.Errorf("%v: %s", err, log.String())
		case <-tick.C:
			if ready {
				continue
			}
			if resp, err := client.Get(e.url + "/"); err == nil {
				resp.Body.Close()
				if ready = resp.StatusCode == 200; ready {
					e.set("ready")
				}
			}
		}
	}
}

func (e *Engine) Stop() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.quit = true
	if e.cmd != nil {
		_ = e.cmd.Process.Kill()
	}
}

// Transcribe har bir bo'lakdan keyin progress'ni chaqiradi.
func (e *Engine) Transcribe(ctx context.Context, samples []float32, progress func(done, total int)) (string, error) {
	var chunks [][]float32
	for _, c := range splitAtPauses(samples) {
		if loudest(c) > silenceLevel { // jim bo'lakda whisper matn to'qib chiqaradi
			chunks = append(chunks, c)
		}
	}
	var texts []string
	for i, c := range chunks {
		progress(i, len(chunks))
		// rubaiSTT vaqt belgilari bilan ishlatilsa, matn boshiga ortiqcha "du." qo'shadi.
		text, err := postAudio(ctx, e.url+"/inference", "", encodeWAV(c), map[string]string{
			"response_format": "json", "temperature": "0.0", "no_timestamps": "true"})
		if err != nil {
			return "", codeError("engine_failed")
		}
		if text != "" {
			texts = append(texts, text)
		}
	}
	return strings.Join(texts, " "), nil
}

func postAudio(ctx context.Context, url, auth string, wav []byte, fields map[string]string) (string, error) {
	var body bytes.Buffer
	w := multipart.NewWriter(&body)
	for k, v := range fields {
		_ = w.WriteField(k, v)
	}
	part, _ := w.CreateFormFile("file", "nutq.wav")
	_, _ = part.Write(wav)
	w.Close()
	req, err := http.NewRequestWithContext(ctx, "POST", url, &body)
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", w.FormDataContentType())
	if auth != "" {
		req.Header.Set("Authorization", auth)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var out struct {
		Text string `json:"text"`
	}
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("status %d", resp.StatusCode)
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", err
	}
	return strings.Join(strings.Fields(out.Text), " "), nil
}

// tail xato xabari uchun chiqishning oxirgi qismini saqlaydi.
type tail struct {
	mu sync.Mutex
	b  []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.b = append(t.b, p...)
	if len(t.b) > 2000 {
		t.b = append([]byte(nil), t.b[len(t.b)-2000:]...)
	}
	return len(p), nil
}

func (t *tail) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return string(t.b)
}
