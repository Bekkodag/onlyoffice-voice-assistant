package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const apiAddr = "127.0.0.1:47820"

// Server ONLYOFFICE paneliga xizmat qiladi: yozish, matnga aylantirish va modelga so'rov yuborish.
type Server struct {
	token  string
	rec    *Recorder
	engine *Engine

	mu          sync.Mutex
	busy        bool
	done, total int
	limit       *time.Timer
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /status", s.status)
	mux.HandleFunc("POST /start", s.start)
	mux.HandleFunc("POST /stop", s.stop)
	mux.HandleFunc("POST /cancel", func(w http.ResponseWriter, _ *http.Request) {
		s.endRecording()
		reply(w, 200, map[string]any{"state": "idle"})
	})
	mux.HandleFunc("POST /autostart", func(w http.ResponseWriter, r *http.Request) {
		if err := setAutostart(r.URL.Query().Get("on") == "1"); err != nil {
			reply(w, 500, map[string]any{"error": "autostart_failed"})
			return
		}
		reply(w, 200, map[string]any{"autostart": autostartEnabled()})
	})
	mux.HandleFunc("/llm/", s.proxy)
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) { reply(w, 404, map[string]any{"error": "not_found"}) })

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Istalgan sahifa so'rov yubora oladi, shuning uchun himoya CORS emas, ulanish kodi.
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		h.Set("Access-Control-Allow-Headers", "X-Ovoz-Token, X-Ovoz-Base, X-Ovoz-Stt, Authorization, Content-Type")
		h.Set("Access-Control-Allow-Private-Network", "true")
		h.Set("Cache-Control", "no-store")
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Ovoz-Token")), []byte(s.token)) != 1 {
			reply(w, 401, map[string]any{"error": "unauthorized"})
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func reply(w http.ResponseWriter, status int, v map[string]any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (s *Server) status(w http.ResponseWriter, _ *http.Request) {
	recording, seconds, level := s.rec.Status()
	engine, got, size := s.engine.Status()
	s.mu.Lock()
	defer s.mu.Unlock()
	state := "idle"
	if s.busy {
		state = "transcribing"
	} else if recording {
		state = "recording"
	}
	reply(w, 200, map[string]any{"version": version, "state": state, "seconds": seconds, "level": level,
		"engine": engine, "modelDone": got, "modelTotal": size, "done": s.done, "total": s.total, "autostart": autostartEnabled()})
}

func (s *Server) start(w http.ResponseWriter, r *http.Request) {
	// Serverdagi STT tanlangan bo'lsa, mahalliy model tayyor bo'lishi shart emas.
	if state, _, _ := s.engine.Status(); state != "ready" && r.Header.Get("X-Ovoz-Stt") == "" {
		reply(w, 503, map[string]any{"error": "engine_" + state})
		return
	}
	s.mu.Lock()
	busy := s.busy
	s.mu.Unlock()
	if busy {
		reply(w, 409, map[string]any{"error": "busy"})
		return
	}
	if !micAllowed() {
		reply(w, 403, map[string]any{"error": "mic_denied"})
		return
	}
	if err := s.rec.Start(); err != nil {
		reply(w, 409, map[string]any{"error": err.Error()})
		return
	}
	// Panel yopilib qolsa ham mikrofon cheksiz ochiq qolmasin.
	s.mu.Lock()
	if s.limit != nil {
		s.limit.Stop()
	}
	s.limit = time.AfterFunc((maxSeconds+60)*time.Second, func() { s.rec.Stop() })
	s.mu.Unlock()
	reply(w, 200, map[string]any{"state": "recording"})
}

func (s *Server) endRecording() []float32 {
	s.mu.Lock()
	if s.limit != nil {
		s.limit.Stop()
		s.limit = nil
	}
	s.mu.Unlock()
	return s.rec.Stop()
}

func (s *Server) stop(w http.ResponseWriter, r *http.Request) {
	if recording, _, _ := s.rec.Status(); !recording {
		reply(w, 409, map[string]any{"error": "not_recording"})
		return
	}
	samples := s.endRecording()
	if len(samples) < sampleRate/2 || loudest(samples) <= silenceLevel {
		reply(w, 422, map[string]any{"error": "silent"})
		return
	}
	s.mu.Lock()
	s.busy, s.done, s.total = true, 0, 0
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.busy = false
		s.mu.Unlock()
	}()

	var text string
	var err error
	if model := r.Header.Get("X-Ovoz-Stt"); model != "" {
		var base *url.URL
		if base, err = modelBase(r); err == nil {
			text, err = postAudio(r.Context(), base.String()+"/audio/transcriptions", r.Header.Get("Authorization"), encodeWAV(samples),
				map[string]string{"model": model, "language": "uz", "response_format": "json"})
		}
		if err != nil {
			err = codeError("stt_failed")
		}
	} else {
		text, err = s.engine.Transcribe(r.Context(), samples, func(done, total int) {
			s.mu.Lock()
			s.done, s.total = done, total
			s.mu.Unlock()
		})
	}
	switch {
	case err != nil:
		reply(w, 502, map[string]any{"error": err.Error()})
	case text == "":
		reply(w, 422, map[string]any{"error": "silent"})
	default:
		reply(w, 200, map[string]any{"text": text})
	}
}

func modelBase(r *http.Request) (*url.URL, error) {
	u, err := url.Parse(strings.TrimRight(r.Header.Get("X-Ovoz-Base"), "/"))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.RawQuery != "" {
		return nil, errors.New("bad base")
	}
	return u, nil
}

// proxy panelning so'rovini modelga uzatadi. Shunda server CORS'ni qo'llamasa ham (masalan, Ollama) panel ishlaydi.
func (s *Server) proxy(w http.ResponseWriter, r *http.Request) {
	base, err := modelBase(r)
	if err != nil {
		reply(w, 400, map[string]any{"error": "bad_url"})
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/llm")
	switch path {
	case "/models", "/chat/completions", "/audio/speech", "/audio/transcriptions":
	default:
		reply(w, 404, map[string]any{"error": "not_found"})
		return
	}
	req, err := http.NewRequestWithContext(r.Context(), r.Method, base.String()+path, r.Body)
	if err != nil {
		reply(w, 400, map[string]any{"error": "bad_url"})
		return
	}
	req.ContentLength = r.ContentLength
	for _, h := range []string{"Authorization", "Content-Type"} {
		if v := r.Header.Get(h); v != "" {
			req.Header.Set(h, v)
		}
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			reply(w, 502, map[string]any{"error": "llm_unreachable"})
		}
		return
	}
	defer resp.Body.Close()
	w.Header().Set("Content-Type", resp.Header.Get("Content-Type"))
	w.Header().Set("Access-Control-Expose-Headers", "X-Ovoz-Upstream")
	w.Header().Set("X-Ovoz-Upstream", "1")
	w.WriteHeader(resp.StatusCode)
	flush := http.NewResponseController(w)
	buf := make([]byte, 8192)
	for {
		n, err := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := w.Write(buf[:n]); werr != nil {
				return
			}
			_ = flush.Flush()
		}
		if err == io.EOF {
			return
		}
		if err != nil {
			panic(http.ErrAbortHandler) // panel uzilishni to'liq javob deb o'ylamasin
		}
	}
}
