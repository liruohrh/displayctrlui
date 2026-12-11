package ddc

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Real output captured from an AOC 22B1H via ddcutil 1.4.1.
const realDetect = `Display 1
   I2C bus:          /dev/i2c-8
   DRM connector:    card1-HDMI-A-1
   Monitor:          AOC:22B1W:GMYK2HA072536

Invalid display
   I2C bus:          /dev/i2c-3
   DRM connector:    card1-eDP-1
   Monitor:          BOE::
`

const realGetVCP = `VCP 10 C 90 100
VCP 14 SNC x01
VCP 60 SNC x00
VCP B6 SNC x03
VCP C8 CNC xff x16 x00 x05
VCP C9 CNC xff xff x00 x02
VCP D6 SNC x01
VCP DF CNC xff xff x02 x01
Feature b0 (Settings) is not readable
VCP E0 ERR
`

func TestParseDetect(t *testing.T) {
	ds := ParseDetect(realDetect)
	if len(ds) != 1 {
		t.Fatalf("want 1 display, got %d: %+v", len(ds), ds)
	}
	d := ds[0]
	if d.Bus != 8 || d.Connector != "card1-HDMI-A-1" || d.Mfg != "AOC" || d.Model != "22B1W" || d.Serial != "GMYK2HA072536" || d.Number != 1 {
		t.Fatalf("bad parse: %+v", d)
	}
}

func TestParseCapabilities(t *testing.T) {
	c := ParseCapabilities(fakeCapabilities)
	if c.Model != "22B1H" || c.MCCSVersion != "2.1" {
		t.Fatalf("model/version: %+v", c)
	}
	if len(c.Commands) != 6 || c.Commands[4] != 0x0C {
		t.Fatalf("commands: %v", c.Commands)
	}
	if len(c.Features) != 22 {
		t.Fatalf("want 22 features, got %d", len(c.Features))
	}
	byCode := map[int]Feature{}
	for _, f := range c.Features {
		byCode[f.Code] = f
	}
	preset := byCode[0x14]
	if len(preset.Values) != 5 || preset.Values[4].Value != 0x0B || preset.Values[4].Name != "User 1" {
		t.Fatalf("preset values: %+v", preset.Values)
	}
	if preset.Kind != KindNonContinuous {
		t.Fatalf("preset kind %s", preset.Kind)
	}
	if byCode[0x04].Readable || byCode[0xB0].Readable || !byCode[0x10].Readable {
		t.Fatal("readability wrong")
	}
	if len(byCode[0x60].Values) != 2 || byCode[0x1A].Name != "Video gain: Blue" {
		t.Fatalf("input/gain: %+v %+v", byCode[0x60], byCode[0x1A])
	}
}

func TestParseCapabilitiesInlineValues(t *testing.T) {
	c := ParseCapabilities("VCP Features:\n   Feature: 60 (Input Source)\n      Values: 0f 11 (interpretation unavailable)\n   Feature: 10 (Brightness)\n")
	if len(c.Features) != 2 || len(c.Features[0].Values) != 2 || c.Features[0].Values[1].Name != "HDMI-1" {
		t.Fatalf("%+v", c.Features)
	}
}

func TestParseGetVCP(t *testing.T) {
	v := ParseGetVCP(realGetVCP)
	if b := v[0x10]; b.Type != "C" || b.Current != 90 || b.Max != 100 {
		t.Fatalf("brightness %+v", b)
	}
	if p := v[0x14]; p.Type != "SNC" || p.Current != 1 {
		t.Fatalf("preset %+v", p)
	}
	if fw := v[0xC9]; fw.Type != "CNC" || fw.Bytes[2] != 0 || fw.Bytes[3] != 2 || fw.Max != 0xFFFF {
		t.Fatalf("fw %+v", fw)
	}
	if e := v[0xE0]; e.Type != "ERR" || e.Error == "" {
		t.Fatalf("err %+v", e)
	}
	if _, ok := v[0xB0]; ok {
		t.Fatal("non-VCP line should be ignored")
	}
}

func TestClientWithFake(t *testing.T) {
	f := NewFakeRunner(0)
	c := NewClient(f)
	ctx := context.Background()

	ds, err := c.Detect(ctx)
	if err != nil || len(ds) != 1 || ds[0].Bus != 8 {
		t.Fatalf("detect %v %+v", err, ds)
	}
	// sRGB (the default) locks brightness: the write succeeds but is ignored.
	if err := c.SetVCP(ctx, 8, VCPBrightness, 42); err != nil {
		t.Fatal(err)
	}
	if f.Get(0x10) != 90 {
		t.Fatalf("brightness should be locked in sRGB, got %d", f.Get(0x10))
	}
	if err := c.SetVCP(ctx, 8, VCPColorPreset, 0x05); err != nil {
		t.Fatal(err)
	}
	if err := c.SetVCP(ctx, 8, VCPBrightness, 42); err != nil {
		t.Fatal(err)
	}
	if err := c.SetVCP(ctx, 8, VCPGainRed, 10); err != nil || f.Get(0x16) != 50 {
		t.Fatalf("gains should be locked outside the user preset: %v %d", err, f.Get(0x16))
	}
	vals, err := c.GetVCP(ctx, 8, VCPBrightness, VCPColorPreset, 0xE0)
	if err != nil {
		t.Fatal(err)
	}
	if vals[0x10].Current != 42 || vals[0x14].Current != 5 || vals[0xE0].Type != "ERR" {
		t.Fatalf("%+v", vals)
	}
	if err := c.SetVCP(ctx, 8, VCPBrightness, 101); err == nil {
		t.Fatal("expected out of range error")
	}
	if _, err := c.GetVCP(ctx, 3, VCPBrightness); err == nil {
		t.Fatal("expected error for wrong bus")
	}
}

func TestCoalescerMergesBursts(t *testing.T) {
	var writes atomic.Int32
	var mu sync.Mutex
	var last int
	gate := make(chan struct{})
	co := NewCoalescer(func(ctx context.Context, bus, code, value int) error {
		if writes.Add(1) == 1 {
			<-gate // hold the first write so later ones pile up
		}
		mu.Lock()
		last = value
		mu.Unlock()
		return nil
	})

	ctx := context.Background()
	var wg sync.WaitGroup
	wg.Add(1)
	go func() { defer wg.Done(); _ = co.Set(ctx, 8, 0x10, 1) }()
	time.Sleep(20 * time.Millisecond)
	for v := 2; v <= 20; v++ {
		wg.Add(1)
		go func(v int) { defer wg.Done(); _ = co.Set(ctx, 8, 0x10, v) }(v)
	}
	time.Sleep(50 * time.Millisecond)
	// Final value must be the newest one even if goroutines raced.
	wg.Add(1)
	go func() { defer wg.Done(); _ = co.Set(ctx, 8, 0x10, 99) }()
	time.Sleep(20 * time.Millisecond)
	close(gate)
	wg.Wait()

	if n := writes.Load(); n > 3 {
		t.Fatalf("expected bursts to be merged, got %d writes", n)
	}
	if last != 99 {
		t.Fatalf("last written value = %d, want 99", last)
	}
}
