package ddc

// Kind classifies how a VCP feature is used.
type Kind string

const (
	KindContinuous    Kind = "continuous"    // integer with a max (brightness…)
	KindNonContinuous Kind = "noncontinuous" // enumerated values (preset, input…)
	KindAction        Kind = "action"        // write-only trigger (reset…)
	KindInfo          Kind = "info"          // read-only information
	KindUnknown       Kind = "unknown"
)

// Common VCP feature codes.
const (
	VCPNewControlValue   = 0x02
	VCPFactoryReset      = 0x04
	VCPResetBrightContr  = 0x05
	VCPResetColor        = 0x08
	VCPBrightness        = 0x10
	VCPContrast          = 0x12
	VCPColorPreset       = 0x14
	VCPGainRed           = 0x16
	VCPGainGreen         = 0x18
	VCPGainBlue          = 0x1A
	VCPInputSource       = 0x60
	VCPVolume            = 0x62
	VCPBlackRed          = 0x6C
	VCPBlackGreen        = 0x6E
	VCPBlackBlue         = 0x70
	VCPSettings          = 0xB0
	VCPDisplayTech       = 0xB6
	VCPControllerType    = 0xC8
	VCPFirmwareLevel     = 0xC9
	VCPPowerMode         = 0xD6
	VCPVersion           = 0xDF
	VCPManufacturerF8    = 0xF8
	VCPAudioMute         = 0x8D
	VCPSharpness         = 0x87
	VCPDisplayUsageTime  = 0xC0
	VCPOSDLanguage       = 0xCC
	VCPDisplayMode       = 0xDC
	VCPRestoreGeometry   = 0x06
	VCPRestoreTVDefaults = 0x0A
)

type featureMeta struct {
	Name   string
	Kind   Kind
	Values map[int]string // well-known value names for non-continuous features
}

var knownFeatures = map[int]featureMeta{
	0x02: {"New control value", KindInfo, nil},
	0x04: {"Restore factory defaults", KindAction, nil},
	0x05: {"Restore factory brightness/contrast defaults", KindAction, nil},
	0x06: {"Restore factory geometry defaults", KindAction, nil},
	0x08: {"Restore color defaults", KindAction, nil},
	0x0A: {"Restore factory TV defaults", KindAction, nil},
	0x0C: {"Color temperature request", KindContinuous, nil},
	0x10: {"Brightness", KindContinuous, nil},
	0x12: {"Contrast", KindContinuous, nil},
	0x14: {"Select color preset", KindNonContinuous, map[int]string{
		0x01: "sRGB", 0x02: "Display Native", 0x03: "4000 K", 0x04: "5000 K", 0x05: "6500 K",
		0x06: "7500 K", 0x07: "8200 K", 0x08: "9300 K", 0x09: "10000 K", 0x0A: "11500 K",
		0x0B: "User 1", 0x0C: "User 2", 0x0D: "User 3",
	}},
	0x16: {"Video gain: Red", KindContinuous, nil},
	0x18: {"Video gain: Green", KindContinuous, nil},
	0x1A: {"Video gain: Blue", KindContinuous, nil},
	0x60: {"Input Source", KindNonContinuous, map[int]string{
		0x01: "VGA-1", 0x02: "VGA-2", 0x03: "DVI-1", 0x04: "DVI-2", 0x05: "Composite-1",
		0x06: "Composite-2", 0x07: "S-Video-1", 0x08: "S-Video-2", 0x09: "Tuner-1",
		0x0A: "Tuner-2", 0x0B: "Tuner-3", 0x0C: "Component-1", 0x0D: "Component-2",
		0x0E: "Component-3", 0x0F: "DisplayPort-1", 0x10: "DisplayPort-2",
		0x11: "HDMI-1", 0x12: "HDMI-2",
	}},
	0x62: {"Audio speaker volume", KindContinuous, nil},
	0x6C: {"Video black level: Red", KindContinuous, nil},
	0x6E: {"Video black level: Green", KindContinuous, nil},
	0x70: {"Video black level: Blue", KindContinuous, nil},
	0x87: {"Sharpness", KindContinuous, nil},
	0x8D: {"Audio mute", KindNonContinuous, map[int]string{0x01: "Mute", 0x02: "Unmute"}},
	0xB0: {"Settings", KindAction, map[int]string{0x01: "Store current settings", 0x02: "Restore factory settings"}},
	0xB6: {"Display technology type", KindInfo, map[int]string{
		0x01: "CRT (shadow mask)", 0x02: "CRT (aperture grill)", 0x03: "LCD (active matrix)",
		0x04: "LCoS", 0x05: "Plasma", 0x06: "OLED", 0x07: "EL", 0x08: "Dynamic MEM", 0x09: "Static MEM",
	}},
	0xC0: {"Display usage time", KindInfo, nil},
	0xC8: {"Display controller type", KindInfo, map[int]string{
		0x01: "Conexant", 0x02: "Genesis", 0x03: "Macronix", 0x04: "IDT", 0x05: "Mstar",
		0x06: "Myson", 0x07: "Philips", 0x08: "PixelWorks", 0x09: "RealTek", 0x0A: "Sage",
		0x0B: "Silicon Image", 0x0C: "SmartASIC", 0x0D: "STMicroelectronics", 0x0E: "Topro",
		0x0F: "Trumpion", 0x10: "Welltrend", 0x11: "Samsung", 0x12: "Novatek", 0x13: "STK",
		0x14: "Silicon Optics", 0x15: "Texas Instruments", 0x16: "Analogix", 0x17: "Quantum Data",
		0x18: "NXP Semiconductors", 0x19: "Chrontel", 0x1A: "Parade Technologies",
		0x1B: "THine Electronics", 0x1C: "Trident", 0x1D: "Micronas",
	}},
	0xC9: {"Display firmware level", KindInfo, nil},
	0xCC: {"OSD Language", KindNonContinuous, nil},
	0xD6: {"Power mode", KindNonContinuous, map[int]string{
		0x01: "On", 0x02: "Standby", 0x03: "Suspend", 0x04: "Off (DPM)", 0x05: "Off (hard)",
	}},
	0xDC: {"Display Mode", KindNonContinuous, nil},
	0xDF: {"VCP Version", KindInfo, nil},
	0xF8: {"Manufacturer specific feature", KindUnknown, nil},
}

// Meta returns metadata for a feature code. Unknown codes get a generic entry.
func Meta(code int) (name string, kind Kind, values map[int]string) {
	if m, ok := knownFeatures[code]; ok {
		return m.Name, m.Kind, m.Values
	}
	if code >= 0xE0 {
		return "Manufacturer specific feature", KindUnknown, nil
	}
	return "", KindUnknown, nil
}

// Readable reports whether a feature can be read with getvcp.
func Readable(code int) bool {
	_, kind, _ := Meta(code)
	return kind != KindAction
}
