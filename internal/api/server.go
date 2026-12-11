// Package api exposes the DDC client and preset store over a JSON HTTP API.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"displayctrlui/internal/ddc"
	"displayctrlui/internal/store"
)

// Server wires HTTP handlers to the DDC client.
type Server struct {
	client *ddc.Client
	co     *ddc.Coalescer
	store  *store.Store
	demo   bool

	mu       sync.Mutex
	displays []ddc.Display
	detected time.Time
	caps     map[int]ddc.Capabilities
}

func New(client *ddc.Client, st *store.Store, demo bool) *Server {
	return &Server{
		client: client,
		co:     ddc.NewCoalescer(client.SetVCP),
		store:  st,
		demo:   demo,
		caps:   map[int]ddc.Capabilities{},
	}
}

// Handler returns the full HTTP handler. static may be nil.
func (s *Server) Handler(static fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/info", s.info)
	mux.HandleFunc("GET /api/displays", s.listDisplays)
	mux.HandleFunc("GET /api/displays/{bus}/capabilities", s.capabilities)
	mux.HandleFunc("GET /api/displays/{bus}/state", s.state)
	mux.HandleFunc("PUT /api/displays/{bus}/vcp/{code}", s.setVCP)
	mux.HandleFunc("POST /api/displays/{bus}/reset/{kind}", s.reset)
	mux.HandleFunc("POST /api/displays/{bus}/save", s.saveSettings)
	mux.HandleFunc("GET /api/presets", s.listPresets)
	mux.HandleFunc("POST /api/presets", s.createPreset)
	mux.HandleFunc("PUT /api/presets/{id}", s.updatePreset)
	mux.HandleFunc("DELETE /api/presets/{id}", s.deletePreset)
	mux.HandleFunc("POST /api/presets/{id}/apply", s.applyPreset)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeErr(w, http.StatusNotFound, errors.New("接口不存在"))
	})
	if static != nil {
		mux.Handle("/", spa(static))
	}
	return logRequests(guard(mux))
}

// guard protects the local API from other websites: the Host header must be a
// loopback name (defeats DNS rebinding) and mutating requests must carry a
// custom header, which cross-origin pages cannot send without a CORS preflight
// that this server never approves.
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		host = strings.Trim(host, "[]")
		if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
			writeErr(w, http.StatusForbidden, errors.New("拒绝非本地 Host 访问"))
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get(CSRFHeader) != "1" {
			writeErr(w, http.StatusForbidden, fmt.Errorf("缺少 %s 请求头", CSRFHeader))
			return
		}
		next.ServeHTTP(w, r)
	})
}

// CSRFHeader must be set to "1" on every non-GET API request.
const CSRFHeader = "X-DisplayCtrl"


// ---- helpers ----------------------------------------------------------------

type apiError struct {
	Error string `json:"error"`
	Hint  string `json:"hint,omitempty"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, err error) {
	writeJSON(w, status, apiError{Error: err.Error(), Hint: ddc.Hint(err)})
}

func ddcStatus(err error) int {
	switch {
	case errors.Is(err, ddc.ErrNotInstalled):
		return http.StatusServiceUnavailable
	case errors.Is(err, context.DeadlineExceeded):
		return http.StatusGatewayTimeout
	}
	return http.StatusBadGateway
}

func pathBus(r *http.Request) (int, error) {
	bus, err := strconv.Atoi(r.PathValue("bus"))
	if err != nil || bus < 0 {
		return 0, fmt.Errorf("非法的总线号 %q", r.PathValue("bus"))
	}
	return bus, nil
}

// parseCode accepts "10", "0x10" (hex) for VCP codes.
func parseCode(s string) (int, error) {
	s = strings.TrimPrefix(strings.ToLower(s), "0x")
	v, err := strconv.ParseInt(s, 16, 32)
	if err != nil || v < 0 || v > 0xFF {
		return 0, fmt.Errorf("非法的 VCP 代码 %q", s)
	}
	return int(v), nil
}

func decode(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return fmt.Errorf("请求体格式错误: %w", err)
	}
	return nil
}

// ---- displays ---------------------------------------------------------------

func (s *Server) info(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"demo": s.demo})
}

func (s *Server) listDisplays(w http.ResponseWriter, r *http.Request) {
	refresh := r.URL.Query().Get("refresh") == "1"
	s.mu.Lock()
	cached, at := s.displays, s.detected
	s.mu.Unlock()
	if cached != nil && !refresh && time.Since(at) < 5*time.Minute {
		writeJSON(w, http.StatusOK, cached)
		return
	}
	ds, err := s.client.Detect(r.Context())
	if err != nil {
		writeErr(w, ddcStatus(err), err)
		return
	}
	if ds == nil {
		ds = []ddc.Display{}
	}
	s.mu.Lock()
	s.displays, s.detected = ds, time.Now()
	if refresh {
		s.caps = map[int]ddc.Capabilities{}
	}
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, ds)
}

func (s *Server) getCaps(ctx context.Context, bus int) (ddc.Capabilities, error) {
	s.mu.Lock()
	c, ok := s.caps[bus]
	s.mu.Unlock()
	if ok {
		return c, nil
	}
	c, err := s.client.Capabilities(ctx, bus)
	if err != nil {
		return c, err
	}
	s.mu.Lock()
	s.caps[bus] = c
	s.mu.Unlock()
	return c, nil
}

func (s *Server) capabilities(w http.ResponseWriter, r *http.Request) {
	bus, err := pathBus(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	c, err := s.getCaps(r.Context(), bus)
	if err != nil {
		writeErr(w, ddcStatus(err), err)
		return
	}
	writeJSON(w, http.StatusOK, c)
}

// state reads every readable feature from the capabilities in one batch.
// ?codes=10,12 limits the read to specific codes.
func (s *Server) state(w http.ResponseWriter, r *http.Request) {
	bus, err := pathBus(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	var codes []int
	if q := r.URL.Query().Get("codes"); q != "" {
		for part := range strings.SplitSeq(q, ",") {
			c, err := parseCode(strings.TrimSpace(part))
			if err != nil {
				writeErr(w, http.StatusBadRequest, err)
				return
			}
			codes = append(codes, c)
		}
	} else {
		caps, err := s.getCaps(r.Context(), bus)
		if err != nil {
			writeErr(w, ddcStatus(err), err)
			return
		}
		for _, f := range caps.Features {
			if f.Readable {
				codes = append(codes, f.Code)
			}
		}
	}
	vals, err := s.client.GetVCP(r.Context(), bus, codes...)
	if err != nil {
		writeErr(w, ddcStatus(err), err)
		return
	}
	out := make(map[string]ddc.Value, len(vals))
	for code, v := range vals {
		out[fmt.Sprintf("%02X", code)] = v
	}
	writeJSON(w, http.StatusOK, map[string]any{"bus": bus, "values": out, "readAt": time.Now()})
}

type setReq struct {
	Value int `json:"value"`
}

func (s *Server) setVCP(w http.ResponseWriter, r *http.Request) {
	bus, err := pathBus(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	code, err := parseCode(r.PathValue("code"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	var req setReq
	if err := decode(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if req.Value < 0 || req.Value > 0xFFFF {
		writeErr(w, http.StatusBadRequest, fmt.Errorf("值超出范围: %d", req.Value))
		return
	}
	if err := s.co.Set(r.Context(), bus, code, req.Value); err != nil {
		writeErr(w, ddcStatus(err), err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"code": code, "value": req.Value})
}

var resetCodes = map[string]int{
	"factory":             ddc.VCPFactoryReset,
	"brightness-contrast": ddc.VCPResetBrightContr,
	"color":               ddc.VCPResetColor,
}

func (s *Server) reset(w http.ResponseWriter, r *http.Request) {
	bus, err := pathBus(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	code, ok := resetCodes[r.PathValue("kind")]
	if !ok {
		writeErr(w, http.StatusBadRequest, fmt.Errorf("未知的恢复类型 %q", r.PathValue("kind")))
		return
	}
	if err := s.client.SetVCP(r.Context(), bus, code, 1); err != nil {
		writeErr(w, ddcStatus(err), err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (s *Server) saveSettings(w http.ResponseWriter, r *http.Request) {
	bus, err := pathBus(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.client.SaveSettings(r.Context(), bus); err != nil {
		writeErr(w, ddcStatus(err), err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

// ---- presets ----------------------------------------------------------------

func (s *Server) listPresets(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.store.List())
}

func validatePreset(p *store.Preset) error {
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" {
		return errors.New("名称不能为空")
	}
	if len([]rune(p.Name)) > 40 {
		return errors.New("名称过长")
	}
	seen := map[int]bool{}
	for _, st := range p.Settings {
		if st.Code < 0 || st.Code > 0xFF || st.Value < 0 || st.Value > 0xFFFF {
			return fmt.Errorf("非法设置 %02X=%d", st.Code, st.Value)
		}
		if seen[st.Code] {
			return fmt.Errorf("重复的 VCP 代码 %02X", st.Code)
		}
		seen[st.Code] = true
	}
	if p.Settings == nil {
		p.Settings = []store.Setting{}
	}
	return nil
}

func (s *Server) createPreset(w http.ResponseWriter, r *http.Request) {
	var p store.Preset
	if err := decode(r, &p); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := validatePreset(&p); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	created, err := s.store.Create(p)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (s *Server) updatePreset(w http.ResponseWriter, r *http.Request) {
	var p store.Preset
	if err := decode(r, &p); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := validatePreset(&p); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	updated, err := s.store.Update(r.PathValue("id"), p)
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, err)
		return
	} else if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) deletePreset(w http.ResponseWriter, r *http.Request) {
	err := s.store.Delete(r.PathValue("id"))
	if errors.Is(err, store.ErrNotFound) {
		writeErr(w, http.StatusNotFound, err)
		return
	} else if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) applyPreset(w http.ResponseWriter, r *http.Request) {
	bus, err := strconv.Atoi(r.URL.Query().Get("bus"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, errors.New("缺少 bus 参数"))
		return
	}
	p, err := s.store.Get(r.PathValue("id"))
	if err != nil {
		writeErr(w, http.StatusNotFound, err)
		return
	}
	failed := []string{}
	var written []store.Setting
	for _, st := range store.Ordered(p.Settings) {
		if err := s.co.Set(r.Context(), bus, st.Code, st.Value); err != nil {
			if r.Context().Err() != nil {
				writeErr(w, ddcStatus(err), err)
				return
			}
			failed = append(failed, fmt.Sprintf("%02X", st.Code))
			continue
		}
		written = append(written, st)
	}
	if len(failed) == len(p.Settings) && len(failed) > 0 {
		writeErr(w, http.StatusBadGateway, fmt.Errorf("应用失败：所有设置都未能写入 (%s)", strings.Join(failed, ", ")))
		return
	}
	ignored := s.verify(r.Context(), bus, written)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      len(failed) == 0 && len(ignored) == 0,
		"failed":  failed,
		"ignored": ignored,
	})
}

// verify reads back written settings and returns the codes whose value the
// monitor silently ignored (e.g. brightness while an AOC is in sRGB mode).
// Input source and power are skipped: their read-back is unreliable.
func (s *Server) verify(ctx context.Context, bus int, written []store.Setting) []string {
	ignored := []string{}
	var codes []int
	for _, st := range written {
		if st.Code != ddc.VCPInputSource && st.Code != ddc.VCPPowerMode {
			codes = append(codes, st.Code)
		}
	}
	if len(codes) == 0 {
		return ignored
	}
	vals, err := s.client.GetVCP(ctx, bus, codes...)
	if err != nil {
		return ignored
	}
	for _, st := range written {
		if v, ok := vals[st.Code]; ok && v.Type != "ERR" && v.Current != st.Value {
			ignored = append(ignored, fmt.Sprintf("%02X", st.Code))
		}
	}
	return ignored
}

// ---- static / logging -------------------------------------------------------

// spa serves files from static and falls back to index.html for client routes.
func spa(static fs.FS) http.Handler {
	files := http.FileServerFS(static)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimPrefix(r.URL.Path, "/")
		if p != "" {
			if _, err := fs.Stat(static, p); err == nil {
				if strings.HasPrefix(p, "assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				files.ServeHTTP(w, r)
				return
			}
		}
		index, err := fs.ReadFile(static, "index.html")
		if err != nil {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte("前端尚未构建：请运行 make build（开发时使用 make dev）\n"))
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(index)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		log.Printf("%s %s %d %s", r.Method, r.URL.RequestURI(), rec.status, time.Since(start).Round(time.Millisecond))
	})
}
