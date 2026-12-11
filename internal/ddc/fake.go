package ddc

import (
	"context"
	"fmt"
	"maps"
	"strconv"
	"strings"
	"sync"
	"time"
)

// FakeRunner emulates ddcutil talking to an AOC 22B1H. It produces the same
// text output as the real binary so the parsers are exercised end to end.
type FakeRunner struct {
	Latency time.Duration
	mu      sync.Mutex
	vals    map[int]int
	Calls   [][]string
}

var fakeDefaults = map[int]int{
	0x10: 90, 0x12: 50, 0x14: 0x01, 0x16: 50, 0x18: 50, 0x1A: 50,
	0x60: 0x02, 0x62: 100, 0x6C: 50, 0x6E: 50, 0x70: 50, 0xD6: 0x01, 0xF8: 0,
}

func NewFakeRunner(latency time.Duration) *FakeRunner {
	f := &FakeRunner{Latency: latency, vals: map[int]int{}}
	maps.Copy(f.vals, fakeDefaults)
	return f
}

const fakeBus = 8

const fakeCapabilities = `Model: 22B1H
MCCS version: 2.1
Commands:
   Op Code: 01 (VCP Request)
   Op Code: 02 (VCP Response)
   Op Code: 03 (VCP Set)
   Op Code: 07 (Timing Request)
   Op Code: 0C (Save Settings)
   Op Code: F3 (Capabilities Request)
VCP Features:
   Feature: 02 (New control value)
   Feature: 04 (Restore factory defaults)
   Feature: 05 (Restore factory brightness/contrast defaults)
   Feature: 08 (Restore color defaults)
   Feature: 10 (Brightness)
   Feature: 12 (Contrast)
   Feature: 14 (Select color preset)
      Values:
         01: sRGB
         05: 6500 K
         06: 7500 K
         08: 9300 K
         0b: User 1
   Feature: 16 (Video gain: Red)
   Feature: 18 (Video gain: Green)
   Feature: 1A (Video gain: Blue)
   Feature: 60 (Input Source)
      Values:
         01: VGA-1
         03: DVI-1
   Feature: 62 (Audio speaker volume)
   Feature: 6C (Video black level: Red)
   Feature: 6E (Video black level: Green)
   Feature: 70 (Video black level: Blue)
   Feature: C8 (Display controller type)
   Feature: C9 (Display firmware level)
   Feature: B0 (Settings)
   Feature: B6 (Display technology type)
   Feature: D6 (Power mode)
   Feature: DF (VCP Version)
   Feature: F8 (Manufacturer specific feature)
`

func (f *FakeRunner) Run(ctx context.Context, args ...string) (string, error) {
	f.mu.Lock()
	f.Calls = append(f.Calls, append([]string{}, args...))
	f.mu.Unlock()
	if f.Latency > 0 {
		select {
		case <-time.After(f.Latency):
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}

	bus := -1
	var rest []string
	for i := 0; i < len(args); i++ {
		switch a := args[i]; {
		case a == "--bus" && i+1 < len(args):
			bus, _ = strconv.Atoi(args[i+1])
			i++
		case strings.HasPrefix(a, "--"):
		default:
			rest = append(rest, a)
		}
	}
	if len(rest) == 0 {
		return "", fmt.Errorf("fake: no command")
	}
	if rest[0] != "detect" && bus != fakeBus {
		return "", &ExecError{Args: args, Stderr: fmt.Sprintf("Display not found: /dev/i2c-%d", bus), Err: fmt.Errorf("exit status 1")}
	}

	f.mu.Lock()
	defer f.mu.Unlock()
	switch rest[0] {
	case "detect":
		return "Display 1\n   I2C bus:          /dev/i2c-8\n   DRM connector:    card1-HDMI-A-1\n   Monitor:          AOC:22B1W:DEMO0000001\n\n", nil
	case "capabilities":
		return fakeCapabilities, nil
	case "getvcp":
		var b strings.Builder
		failed := false
		for _, tok := range rest[1:] {
			c, err := strconv.ParseInt(tok, 16, 32)
			if err != nil {
				continue
			}
			b.WriteString(f.terse(int(c), &failed))
		}
		if failed {
			return b.String(), &ExecError{Args: args, Stdout: b.String(), Err: fmt.Errorf("exit status 1")}
		}
		return b.String(), nil
	case "setvcp":
		if len(rest) < 3 {
			return "", fmt.Errorf("fake: setvcp needs code and value")
		}
		c, _ := strconv.ParseInt(rest[1], 16, 32)
		v, _ := strconv.Atoi(rest[2])
		return "", f.set(int(c), v, args)
	case "scs":
		return "", nil
	}
	return "", fmt.Errorf("fake: unsupported command %q", rest[0])
}

func (f *FakeRunner) terse(code int, failed *bool) string {
	switch code {
	case 0x02:
		return "VCP 02 CNC x00 x02 x00 x01\n"
	case 0x10, 0x12, 0x16, 0x18, 0x1A, 0x62, 0x6C, 0x6E, 0x70:
		return fmt.Sprintf("VCP %02X C %d 100\n", code, f.vals[code])
	case 0x14, 0x60, 0xD6:
		return fmt.Sprintf("VCP %02X SNC x%02x\n", code, f.vals[code])
	case 0xB6:
		return "VCP B6 SNC x03\n"
	case 0xC8:
		return "VCP C8 CNC xff x16 x00 x05\n"
	case 0xC9:
		return "VCP C9 CNC xff xff x00 x02\n"
	case 0xDF:
		return "VCP DF CNC xff xff x02 x01\n"
	case 0x04, 0x05, 0x08, 0xB0:
		*failed = true
		return fmt.Sprintf("Feature %02x is not readable\n", code)
	}
	*failed = true
	return fmt.Sprintf("VCP %02X ERR\n", code)
}

func (f *FakeRunner) set(code, v int, args []string) error {
	bad := func(msg string) error {
		return &ExecError{Args: args, Stderr: msg, Err: fmt.Errorf("exit status 1")}
	}
	switch code {
	case 0x10, 0x12, 0x16, 0x18, 0x1A, 0x62, 0x6C, 0x6E, 0x70:
		if v > 100 {
			return bad(fmt.Sprintf("Value %d exceeds max 100", v))
		}
		// Like the real AOC 22B1H: the sRGB preset locks brightness, contrast and
		// gains, and every non-user preset locks the gains. Locked writes are
		// silently ignored (the command still succeeds with --noverify).
		preset := f.vals[0x14]
		isGain := code == 0x16 || code == 0x18 || code == 0x1A
		if (preset == 0x01 && (code == 0x10 || code == 0x12 || isGain)) || (isGain && preset != 0x0B) {
			return nil
		}
		f.vals[code] = v
	case 0x14, 0x60, 0xD6, 0xF8:
		f.vals[code] = v
	case 0x04:
		for k, d := range fakeDefaults {
			if k != 0x60 && k != 0xD6 {
				f.vals[k] = d
			}
		}
	case 0x05:
		f.vals[0x10], f.vals[0x12] = fakeDefaults[0x10], fakeDefaults[0x12]
	case 0x08:
		for _, k := range []int{0x14, 0x16, 0x18, 0x1A, 0x6C, 0x6E, 0x70} {
			f.vals[k] = fakeDefaults[k]
		}
	case 0xB0:
	default:
		return bad(fmt.Sprintf("Feature %02x unsupported", code))
	}
	return nil
}

// Get returns the current emulated value (test helper).
func (f *FakeRunner) Get(code int) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.vals[code]
}
