package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSplitAtPauses(t *testing.T) {
	tone := func(sec float64) []float32 {
		s := make([]float32, int(sec*sampleRate))
		for i := range s {
			s[i] = 0.3
		}
		return s
	}
	for _, sec := range []float64{0, 0.01, 24.9, 25.5, 61, 900} {
		in := tone(sec)
		n := 0
		for _, c := range splitAtPauses(in) {
			if len(c) > 25*sampleRate+sampleRate/10 {
				t.Errorf("%v s: bo'lak juda uzun: %d", sec, len(c))
			}
			n += len(c)
		}
		if n != len(in) {
			t.Errorf("%v s: %d namunadan %d tasi qoldi", sec, len(in), n)
		}
	}
	in := append(append(tone(18), make([]float32, sampleRate/2)...), tone(20)...)
	if cut := len(splitAtPauses(in)[0]); cut < 18*sampleRate || cut > 18*sampleRate+sampleRate/2 {
		t.Errorf("pauzada bo'linmadi: %d", cut)
	}
}

func TestWAVRoundTrip(t *testing.T) {
	out, err := decodeWAV(encodeWAV([]float32{0, 0.5, -0.5, 2}))
	if err != nil || len(out) != 4 || out[1] < 0.49 || out[2] > -0.49 || out[3] < 0.99 {
		t.Fatal(out, err)
	}
	if _, err := decodeWAV([]byte("xato")); err == nil {
		t.Fatal("xato fayl qabul qilindi")
	}
}

func TestServer(t *testing.T) {
	llm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer k" || r.Header.Get("X-Ovoz-Token") != "" {
			w.WriteHeader(500)
			return
		}
		b, _ := io.ReadAll(r.Body)
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(201)
		_, _ = w.Write(b)
	}))
	defer llm.Close()
	s := httptest.NewServer((&Server{token: "kod", rec: &Recorder{}, engine: &Engine{state: "loading"}}).Handler())
	defer s.Close()
	call := func(method, path, token, base string) (*http.Response, string) {
		req, _ := http.NewRequest(method, s.URL+path, strings.NewReader("salom"))
		req.Header.Set("X-Ovoz-Token", token)
		req.Header.Set("X-Ovoz-Base", base)
		req.Header.Set("Authorization", "Bearer k")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp, string(b)
	}
	for _, c := range []struct {
		method, path, token, base string
		status                    int
		body                      string
	}{
		{"GET", "/status", "", "", 401, "unauthorized"},
		{"POST", "/llm/chat/completions", "xato", llm.URL + "/v1", 401, "unauthorized"},
		{"OPTIONS", "/start", "", "", 204, ""},
		{"GET", "/status", "kod", "", 200, `"engine":"loading"`},
		{"POST", "/start", "kod", "", 503, "engine_loading"},
		{"POST", "/stop", "kod", "", 409, "not_recording"},
		{"POST", "/llm/chat/completions", "kod", llm.URL + "/v1", 201, "salom"},
		{"POST", "/llm/admin", "kod", llm.URL + "/v1", 404, "not_found"},
		{"GET", "/llm/models", "kod", "file:///etc/passwd", 400, "bad_url"},
		{"GET", "/llm/models", "kod", "http://127.0.0.1:1/v1", 502, "llm_unreachable"},
	} {
		resp, body := call(c.method, c.path, c.token, c.base)
		if resp.StatusCode != c.status || !strings.Contains(body, c.body) {
			t.Errorf("%s %s: %d %q", c.method, c.path, resp.StatusCode, body)
		}
	}
}

func TestInstallPlugin(t *testing.T) {
	root := filepath.Join(t.TempDir(), "sdkjs-plugins")
	other := filepath.Join(root, "{BOSHQA}", "config.json")
	_ = os.MkdirAll(filepath.Dir(other), 0o755)
	_ = os.WriteFile(other, []byte("x"), 0o644)
	for range 2 {
		if err := installPlugin(root, `ko"d`); err != nil {
			t.Fatal(err)
		}
	}
	pairing, _ := os.ReadFile(filepath.Join(root, pluginGUID, "scripts", "pairing.js"))
	if string(pairing) != "window.OVOZ_PAIRING = \"ko\\\"d\";\n" {
		t.Error(string(pairing))
	}
	for _, f := range []string{"config.json", "index.html", "resources/light/icon@2x.png"} {
		if _, err := os.Stat(filepath.Join(root, pluginGUID, f)); err != nil {
			t.Error(err)
		}
	}
	if b, _ := os.ReadFile(other); string(b) != "x" {
		t.Error("boshqa plaginga tegildi")
	}
}

func TestDownload(t *testing.T) {
	data := []byte(strings.Repeat("model", 1000))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeContent(w, r, "m", modTime, strings.NewReader(string(data)))
	}))
	defer srv.Close()
	sum := sha256.Sum256(data)
	oldURL, oldSum := modelURL, modelSHA256
	defer func() { modelURL, modelSHA256 = oldURL, oldSum }()
	modelURL, modelSHA256 = srv.URL, hex.EncodeToString(sum[:])
	path := filepath.Join(t.TempDir(), "model.bin")
	for _, have := range [][]byte{nil, data[:1234], data} { // yangi, uzilgan va to'liq yuklangan
		os.Remove(path)
		if have != nil {
			_ = os.WriteFile(path+".part", have, 0o600)
		}
		if err := (&Engine{}).download(path); err != nil {
			t.Fatal(len(have), err)
		}
		if got, _ := os.ReadFile(path); string(got) != string(data) {
			t.Fatal("fayl mos emas")
		}
	}
	os.Remove(path)
	modelSHA256 = "boshqa"
	if (&Engine{}).download(path) == nil {
		t.Fatal("buzilgan model qabul qilindi")
	}
	if _, err := os.Stat(path); err == nil {
		t.Fatal("buzilgan model saqlandi")
	}
}

// Yozuv inglizcha (Kennedi nutqi, jamoat mulki): bu aniqlikni emas, butun zanjir ishlashini tekshiradi.
// Haqiqiy model bilan: OVOZ_ENGINE va OVOZ_TEST_MODEL berilganda ishlaydi (CI).
func TestRealEngine(t *testing.T) {
	model := os.Getenv("OVOZ_TEST_MODEL")
	if model == "" {
		t.Skip("OVOZ_TEST_MODEL berilmagan")
	}
	data, err := os.ReadFile("../../tests/jfk.wav")
	if err != nil {
		t.Fatal(err)
	}
	samples, err := decodeWAV(data)
	if err != nil {
		t.Fatal(err)
	}
	e := &Engine{modelPath: model, state: "loading"}
	go e.Run()
	defer e.Stop()
	waitReady(t, e)
	text, err := e.Transcribe(context.Background(), samples, func(int, int) {})
	if err != nil || len(strings.Fields(text)) < 3 {
		t.Fatalf("%q %v", text, err)
	}
	t.Log(text)
}
