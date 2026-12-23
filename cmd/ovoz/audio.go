package main

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"sync"

	"github.com/gen2brain/malgo"
)

const (
	sampleRate   = 16000
	maxSeconds   = 15 * 60
	silenceLevel = 0.003
)

// Recorder mikrofondan 16 kHz mono yozadi.
type Recorder struct {
	mu      sync.Mutex
	ctx     *malgo.AllocatedContext
	device  *malgo.Device
	samples []float32
	level   float64
}

func (r *Recorder) Start() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.device != nil {
		return nil
	}
	ctx, err := malgo.InitContext(nil, malgo.ContextConfig{}, nil)
	if err != nil {
		return codeError("no_input")
	}
	conf := malgo.DefaultDeviceConfig(malgo.Capture)
	conf.Capture.Format = malgo.FormatF32
	conf.Capture.Channels = 1
	conf.SampleRate = sampleRate
	r.samples, r.level = nil, 0
	device, err := malgo.InitDevice(ctx.Context, conf, malgo.DeviceCallbacks{Data: func(_, in []byte, _ uint32) { r.append(in) }})
	if err == nil {
		if err = device.Start(); err != nil {
			device.Uninit()
		}
	}
	if err != nil {
		_ = ctx.Uninit()
		ctx.Free()
		return codeError("no_input")
	}
	r.ctx, r.device = ctx, device
	return nil
}

func (r *Recorder) append(in []byte) {
	chunk := make([]float32, len(in)/4)
	for i := range chunk {
		chunk[i] = math.Float32frombits(binary.LittleEndian.Uint32(in[i*4:]))
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.level = rms(chunk)
	if len(r.samples) < maxSeconds*sampleRate {
		r.samples = append(r.samples, chunk...)
	}
}

func (r *Recorder) Status() (recording bool, seconds, level float64) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.device != nil, float64(len(r.samples)) / sampleRate, r.level
}

// Stop qulfni ushlab turmasdan to'xtatadi: qurilma oxirgi bo'lakni append orqali berib bo'lishi kerak.
func (r *Recorder) Stop() []float32 {
	r.mu.Lock()
	device, ctx := r.device, r.ctx
	r.device, r.ctx = nil, nil
	r.mu.Unlock()
	if device == nil {
		return nil
	}
	device.Uninit()
	_ = ctx.Uninit()
	ctx.Free()
	r.mu.Lock()
	defer r.mu.Unlock()
	s := r.samples
	r.samples, r.level = nil, 0
	return s
}

func rms(s []float32) float64 {
	if len(s) == 0 {
		return 0
	}
	var sum float64
	for _, v := range s {
		sum += float64(v) * float64(v)
	}
	return math.Sqrt(sum / float64(len(s)))
}

func loudest(s []float32) float64 {
	var m float64
	for i := 0; i < len(s); i += 1600 {
		m = max(m, rms(s[i:min(i+1600, len(s))]))
	}
	return m
}

// splitAtPauses uzun yozuvni eng jim joylaridan 25 soniyagacha bo'laklarga ajratadi.
// Whisper 30 soniyalik oyna bilan ishlaydi va oyna chegarasida gaplarni tushirib qoldirishi mumkin.
func splitAtPauses(s []float32) [][]float32 {
	const frame, window = sampleRate * 3 / 100, 10
	const shortest, longest = 10 * sampleRate / frame, 25 * sampleRate / frame
	energy := make([]float64, len(s)/frame)
	for i := range energy {
		energy[i] = rms(s[i*frame : (i+1)*frame])
	}
	var chunks [][]float32
	start := 0
	for len(energy)-start > longest {
		best, quietest := 0, math.Inf(1)
		for i := start + shortest; i <= start+longest-window; i++ {
			var e float64
			for _, v := range energy[i : i+window] {
				e += v
			}
			if e <= quietest {
				quietest, best = e, i
			}
		}
		cut := best + window/2
		chunks = append(chunks, s[start*frame:cut*frame])
		start = cut
	}
	return append(chunks, s[start*frame:])
}

func encodeWAV(s []float32) []byte {
	b := make([]byte, 44+len(s)*2)
	le := binary.LittleEndian
	copy(b, "RIFF")
	le.PutUint32(b[4:], uint32(36+len(s)*2))
	copy(b[8:], "WAVEfmt ")
	le.PutUint32(b[16:], 16)
	le.PutUint16(b[20:], 1)
	le.PutUint16(b[22:], 1)
	le.PutUint32(b[24:], sampleRate)
	le.PutUint32(b[28:], sampleRate*2)
	le.PutUint16(b[32:], 2)
	le.PutUint16(b[34:], 16)
	copy(b[36:], "data")
	le.PutUint32(b[40:], uint32(len(s)*2))
	for i, v := range s {
		le.PutUint16(b[44+i*2:], uint16(int16(max(-1, min(1, v))*32767)))
	}
	return b
}

func decodeWAV(b []byte) ([]float32, error) {
	bad := errors.New("fayl 16 kHz, mono, 16-bit WAV bo'lishi kerak")
	if len(b) < 12 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		return nil, bad
	}
	le, ok := binary.LittleEndian, false
	for p := 12; p+8 <= len(b); {
		id, size := string(b[p:p+4]), int(le.Uint32(b[p+4:]))
		p += 8
		if id == "fmt " && size >= 16 && p+16 <= len(b) {
			ok = le.Uint16(b[p:]) == 1 && le.Uint16(b[p+2:]) == 1 && le.Uint32(b[p+4:]) == sampleRate && le.Uint16(b[p+14:]) == 16
		}
		if id == "data" {
			if !ok {
				return nil, bad
			}
			data := b[p:min(p+size, len(b))]
			out := make([]float32, len(data)/2)
			for i := range out {
				out[i] = float32(int16(le.Uint16(data[i*2:]))) / 32768
			}
			return out, nil
		}
		p += size + size%2
	}
	return nil, fmt.Errorf("%w (data topilmadi)", bad)
}
