package ddc

import (
	"bufio"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Display is one monitor found by `ddcutil detect`.
type Display struct {
	Number    int    `json:"number"`
	Bus       int    `json:"bus"`
	Connector string `json:"connector"`
	Mfg       string `json:"mfg"`
	Model     string `json:"model"`
	Serial    string `json:"serial"`
}

// ValueName is a named value of a non-continuous feature.
type ValueName struct {
	Value int    `json:"value"`
	Name  string `json:"name"`
}

// Feature is one VCP feature from the capabilities string.
type Feature struct {
	Code     int         `json:"code"`
	Name     string      `json:"name"`
	Kind     Kind        `json:"kind"`
	Readable bool        `json:"readable"`
	Values   []ValueName `json:"values,omitempty"`
}

// Capabilities is the parsed result of `ddcutil capabilities`.
type Capabilities struct {
	Model       string    `json:"model"`
	MCCSVersion string    `json:"mccsVersion"`
	Commands    []int     `json:"commands"`
	Features    []Feature `json:"features"`
}

// Has reports whether the capabilities include code.
func (c *Capabilities) Has(code int) bool {
	for _, f := range c.Features {
		if f.Code == code {
			return true
		}
	}
	return false
}

// Value is one VCP reading.
type Value struct {
	Code int    `json:"code"`
	Type string `json:"type"` // C, SNC, CNC, T, ERR
	// Current/Max are meaningful for C (continuous). For SNC, Current is the SL byte.
	// For CNC, Current = SH<<8|SL and Max = MH<<8|ML.
	Current int    `json:"current"`
	Max     int    `json:"max"`
	Bytes   []int  `json:"bytes,omitempty"` // raw mh ml sh sl for CNC
	Raw     string `json:"raw,omitempty"`
	Error   string `json:"error,omitempty"`
}

// ParseDetect parses `ddcutil detect` / `detect --terse` output.
func ParseDetect(out string) []Display {
	var res []Display
	var cur *Display
	invalid := false
	flush := func() {
		if cur != nil && !invalid && cur.Bus >= 0 {
			res = append(res, *cur)
		}
		cur = nil
		invalid = false
	}
	sc := bufio.NewScanner(strings.NewReader(out))
	for sc.Scan() {
		line := sc.Text()
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		if !strings.HasPrefix(line, " ") && !strings.HasPrefix(line, "\t") {
			// section header: "Display 1" or "Invalid display"
			flush()
			cur = &Display{Bus: -1}
			if num, ok := strings.CutPrefix(trimmed, "Display "); ok {
				cur.Number, _ = strconv.Atoi(strings.TrimSpace(num))
			} else {
				invalid = true
			}
			continue
		}
		if cur == nil {
			continue
		}
		key, val, ok := strings.Cut(trimmed, ":")
		if !ok {
			continue
		}
		val = strings.TrimSpace(val)
		switch strings.TrimSpace(key) {
		case "I2C bus":
			if i := strings.LastIndex(val, "i2c-"); i >= 0 {
				cur.Bus, _ = strconv.Atoi(val[i+4:])
			}
		case "DRM connector":
			cur.Connector = val
		case "Monitor":
			parts := strings.SplitN(val, ":", 3)
			for len(parts) < 3 {
				parts = append(parts, "")
			}
			cur.Mfg, cur.Model, cur.Serial = parts[0], parts[1], parts[2]
		}
	}
	flush()
	return res
}

var (
	reFeature = regexp.MustCompile(`^Feature:\s*([0-9A-Fa-f]{2})\s*(?:\((.*)\))?`)
	reValue   = regexp.MustCompile(`^([0-9A-Fa-f]{2}):\s*(.*)$`)
	reOpCode  = regexp.MustCompile(`^Op Code:\s*([0-9A-Fa-f]{2})`)
	reHexTok  = regexp.MustCompile(`\b[0-9A-Fa-f]{2}\b`)
)

// ParseCapabilities parses the verbose output of `ddcutil capabilities`.
func ParseCapabilities(out string) Capabilities {
	var caps Capabilities
	var cur *Feature
	inValues := false
	push := func() {
		if cur != nil {
			caps.Features = append(caps.Features, *cur)
		}
		cur = nil
		inValues = false
	}
	sc := bufio.NewScanner(strings.NewReader(out))
	for sc.Scan() {
		t := strings.TrimSpace(sc.Text())
		switch {
		case t == "":
			continue
		case strings.HasPrefix(t, "Model:"):
			caps.Model = strings.TrimSpace(strings.TrimPrefix(t, "Model:"))
		case strings.HasPrefix(t, "MCCS version:"):
			caps.MCCSVersion = strings.TrimSpace(strings.TrimPrefix(t, "MCCS version:"))
		case reOpCode.MatchString(t):
			m := reOpCode.FindStringSubmatch(t)
			v, _ := strconv.ParseInt(m[1], 16, 32)
			caps.Commands = append(caps.Commands, int(v))
		case reFeature.MatchString(t):
			push()
			m := reFeature.FindStringSubmatch(t)
			code, _ := strconv.ParseInt(m[1], 16, 32)
			name, kind, _ := Meta(int(code))
			if m[2] != "" {
				name = m[2]
			}
			cur = &Feature{Code: int(code), Name: name, Kind: kind, Readable: Readable(int(code))}
		case cur != nil && strings.HasPrefix(t, "Values:"):
			inValues = true
			rest := strings.TrimSpace(strings.TrimPrefix(t, "Values:"))
			if rest != "" {
				// e.g. "Values: 01 03 (interpretation unavailable)"
				_, _, known := Meta(cur.Code)
				for _, tok := range reHexTok.FindAllString(strings.Split(rest, "(")[0], -1) {
					v, _ := strconv.ParseInt(tok, 16, 32)
					name := known[int(v)]
					if name == "" {
						name = fmt.Sprintf("0x%02x", v)
					}
					cur.Values = append(cur.Values, ValueName{int(v), name})
				}
				inValues = false
			}
		case cur != nil && inValues && reValue.MatchString(t):
			m := reValue.FindStringSubmatch(t)
			v, _ := strconv.ParseInt(m[1], 16, 32)
			cur.Values = append(cur.Values, ValueName{int(v), strings.TrimSpace(m[2])})
		default:
			inValues = false
		}
	}
	push()
	return caps
}

// ParseGetVCP parses `ddcutil getvcp ... --terse` output.
func ParseGetVCP(out string) map[int]Value {
	res := map[int]Value{}
	sc := bufio.NewScanner(strings.NewReader(out))
	for sc.Scan() {
		f := strings.Fields(sc.Text())
		if len(f) < 3 || f[0] != "VCP" {
			continue
		}
		c, err := strconv.ParseInt(f[1], 16, 32)
		if err != nil {
			continue
		}
		code := int(c)
		v := Value{Code: code, Type: f[2]}
		args := f[3:]
		switch f[2] {
		case "C":
			if len(args) >= 2 {
				v.Current, _ = strconv.Atoi(args[0])
				v.Max, _ = strconv.Atoi(args[1])
			}
		case "SNC":
			if len(args) >= 1 {
				v.Current = parseX(args[0])
			}
		case "CNC":
			if len(args) >= 4 {
				v.Bytes = []int{parseX(args[0]), parseX(args[1]), parseX(args[2]), parseX(args[3])}
				v.Max = v.Bytes[0]<<8 | v.Bytes[1]
				v.Current = v.Bytes[2]<<8 | v.Bytes[3]
			}
		case "ERR":
			v.Error = "读取失败或不支持"
		default:
			v.Raw = strings.Join(args, " ")
		}
		res[code] = v
	}
	return res
}

func parseX(s string) int {
	s = strings.TrimPrefix(strings.TrimPrefix(s, "x"), "0x")
	v, _ := strconv.ParseInt(s, 16, 32)
	return int(v)
}
