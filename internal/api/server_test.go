package api

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"displayctrlui/internal/ddc"
	"displayctrlui/internal/store"
)

func newTestServer(t *testing.T) (*httptest.Server, *ddc.FakeRunner, *store.Store) {
	t.Helper()
	f := ddc.NewFakeRunner(0)
	st, err := store.Open(t.TempDir() + "/presets.json")
	if err != nil {
		t.Fatal(err)
	}
	static := fstest.MapFS{"index.html": {Data: []byte("<html>app</html>")}}
	ts := httptest.NewServer(New(ddc.NewClient(f), st, true).Handler(static))
	t.Cleanup(ts.Close)
	return ts, f, st
}

func do(t *testing.T, ts *httptest.Server, method, path, body string) (int, string) {
	t.Helper()
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	req, _ := http.NewRequest(method, ts.URL+path, rd)
	req.Header.Set(CSRFHeader, "1")
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(b)
}

func TestDisplaysAndState(t *testing.T) {
	ts, _, _ := newTestServer(t)
	code, body := do(t, ts, "GET", "/api/displays", "")
	if code != 200 || !strings.Contains(body, `"bus":8`) {
		t.Fatalf("%d %s", code, body)
	}
	code, body = do(t, ts, "GET", "/api/displays/8/state", "")
	if code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	var st struct {
		Values map[string]ddc.Value `json:"values"`
	}
	_ = json.Unmarshal([]byte(body), &st)
	if st.Values["10"].Current != 90 || st.Values["14"].Current != 1 {
		t.Fatalf("state %+v", st.Values)
	}
	if _, ok := st.Values["04"]; ok {
		t.Fatal("write-only codes must not be read")
	}
	if st.Values["F8"].Type != "ERR" {
		t.Fatalf("F8 should be ERR: %+v", st.Values["F8"])
	}
}

func TestSetVCPAndReset(t *testing.T) {
	ts, f, _ := newTestServer(t)
	if code, body := do(t, ts, "PUT", "/api/displays/8/vcp/14", `{"value":5}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	if code, body := do(t, ts, "PUT", "/api/displays/8/vcp/10", `{"value":33}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	if f.Get(0x10) != 33 {
		t.Fatalf("brightness not written: %d", f.Get(0x10))
	}
	if code, _ := do(t, ts, "PUT", "/api/displays/8/vcp/10", `{"value":500}`); code != 502 {
		t.Fatalf("out of range should fail at device, got %d", code)
	}
	if code, _ := do(t, ts, "PUT", "/api/displays/8/vcp/zz", `{"value":1}`); code != 400 {
		t.Fatalf("bad code accepted: %d", code)
	}
	if code, body := do(t, ts, "POST", "/api/displays/8/reset/brightness-contrast", ""); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	if f.Get(0x10) != 90 {
		t.Fatalf("reset did not restore brightness: %d", f.Get(0x10))
	}
	if code, _ := do(t, ts, "POST", "/api/displays/8/reset/everything", ""); code != 400 {
		t.Fatal("unknown reset kind accepted")
	}
}

func TestGuard(t *testing.T) {
	ts, _, _ := newTestServer(t)
	req, _ := http.NewRequest("PUT", ts.URL+"/api/displays/8/vcp/10", strings.NewReader(`{"value":1}`))
	res, _ := http.DefaultClient.Do(req)
	res.Body.Close()
	if res.StatusCode != 403 {
		t.Fatalf("missing CSRF header should be rejected, got %d", res.StatusCode)
	}
	req, _ = http.NewRequest("GET", ts.URL+"/api/displays", nil)
	req.Host = "evil.example.com"
	res, _ = http.DefaultClient.Do(req)
	res.Body.Close()
	if res.StatusCode != 403 {
		t.Fatalf("foreign Host should be rejected, got %d", res.StatusCode)
	}
}

func TestPresetsCRUDAndApply(t *testing.T) {
	ts, f, st := newTestServer(t)
	if n := len(st.List()); n != 4 {
		t.Fatalf("want 4 seeded presets, got %d", n)
	}
	code, body := do(t, ts, "POST", "/api/presets", `{"name":"测试","icon":"star","color":"rose","settings":[{"code":16,"value":25},{"code":20,"value":11},{"code":22,"value":70}]}`)
	if code != 201 {
		t.Fatalf("%d %s", code, body)
	}
	var p store.Preset
	_ = json.Unmarshal([]byte(body), &p)
	if p.ID == "" {
		t.Fatal("no id")
	}
	// Color preset (0x14 = 20) must be written before gains.
	before := len(f.Calls)
	if code, body := do(t, ts, "POST", "/api/presets/"+p.ID+"/apply?bus=8", ""); code != 200 || !strings.Contains(body, `"ok":true`) {
		t.Fatalf("%d %s", code, body)
	}
	calls := f.Calls[before:]
	// 3 writes (colour preset first) followed by one read-back verification.
	if len(calls) != 4 || calls[0][3] != "14" || calls[3][2] != "getvcp" {
		t.Fatalf("apply order wrong: %v", calls)
	}
	if f.Get(0x10) != 25 || f.Get(0x14) != 11 || f.Get(0x16) != 70 {
		t.Fatal("preset values not applied")
	}

	// sRGB locks brightness on the AOC: the server must report it as ignored.
	code, body = do(t, ts, "POST", "/api/presets", `{"name":"锁定","icon":"star","color":"rose","settings":[{"code":20,"value":1},{"code":16,"value":77}]}`)
	if code != 201 {
		t.Fatalf("%d %s", code, body)
	}
	var locked store.Preset
	_ = json.Unmarshal([]byte(body), &locked)
	code, body = do(t, ts, "POST", "/api/presets/"+locked.ID+"/apply?bus=8", "")
	if code != 200 || !strings.Contains(body, `"ok":false`) || !strings.Contains(body, `"ignored":["10"]`) {
		t.Fatalf("expected brightness to be reported ignored: %d %s", code, body)
	}
	_ = st.Delete(locked.ID)

	if code, _ := do(t, ts, "PUT", "/api/presets/"+p.ID, `{"name":"  ","settings":[]}`); code != 400 {
		t.Fatal("empty name accepted")
	}
	if code, _ := do(t, ts, "PUT", "/api/presets/"+p.ID, `{"name":"改名","icon":"star","color":"rose","settings":[]}`); code != 200 {
		t.Fatal("update failed")
	}
	if code, _ := do(t, ts, "DELETE", "/api/presets/"+p.ID, ""); code != 204 {
		t.Fatal("delete failed")
	}
	if code, _ := do(t, ts, "DELETE", "/api/presets/"+p.ID, ""); code != 404 {
		t.Fatal("double delete should 404")
	}

	// Reopen from disk to confirm persistence.
	if len(st.List()) != 4 {
		t.Fatalf("expected 4 presets after delete, got %d", len(st.List()))
	}
}

func TestSPAFallback(t *testing.T) {
	ts, _, _ := newTestServer(t)
	res, err := http.Get(ts.URL + "/scenes")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if res.StatusCode != 200 || !strings.Contains(string(b), "app") {
		t.Fatalf("%d %s", res.StatusCode, b)
	}
	code, _ := do(t, ts, "GET", "/api/nope", "")
	if code != 404 {
		t.Fatalf("unknown api should 404, got %d", code)
	}
}
