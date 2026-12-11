// Package store persists user scenes ("情景预设") as JSON.
package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Setting is one VCP code/value pair inside a preset.
type Setting struct {
	Code  int `json:"code"`
	Value int `json:"value"`
}

// Preset is a named collection of VCP settings applied together.
type Preset struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Icon      string    `json:"icon"`
	Color     string    `json:"color"`
	Settings  []Setting `json:"settings"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

var ErrNotFound = errors.New("预设不存在")

// Store is a file-backed preset store safe for concurrent use.
type Store struct {
	path    string
	mu      sync.Mutex
	presets []Preset
}

// DefaultPath returns ~/.config/displayctrlui/presets.json (XDG aware).
func DefaultPath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		dir = "."
	}
	return filepath.Join(dir, "displayctrlui", "presets.json")
}

// Open loads presets from path, seeding built-in scenes on first run.
// An empty path keeps presets in memory only.
func Open(path string) (*Store, error) {
	s := &Store{path: path}
	if path == "" {
		s.presets = seed()
		return s, nil
	}
	data, err := os.ReadFile(path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		s.presets = seed()
		return s, s.save()
	case err != nil:
		return nil, err
	}
	if err := json.Unmarshal(data, &s.presets); err != nil {
		return nil, err
	}
	return s, nil
}

func seed() []Preset {
	now := time.Now()
	mk := func(name, icon, color string, kv ...int) Preset {
		p := Preset{ID: newID(), Name: name, Icon: icon, Color: color, CreatedAt: now, UpdatedAt: now}
		for i := 0; i+1 < len(kv); i += 2 {
			p.Settings = append(p.Settings, Setting{kv[i], kv[i+1]})
		}
		return p
	}
	return []Preset{
		// Note: AOC monitors lock brightness/contrast in sRGB and RGB gains outside
		// the user preset, so scenes that adjust those use 6500K / User 1.
		mk("办公", "briefcase", "sky", 0x14, 0x05, 0x10, 60, 0x12, 50),
		mk("阅读", "book-open", "amber", 0x14, 0x05, 0x10, 40, 0x12, 45),
		mk("观影", "clapperboard", "violet", 0x14, 0x05, 0x10, 85, 0x12, 60),
		mk("夜间", "moon", "orange", 0x14, 0x0B, 0x16, 50, 0x18, 42, 0x1A, 28, 0x10, 15, 0x12, 45),
	}
}

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (s *Store) save() error {
	if s.path == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(s.presets, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// List returns a copy of all presets.
func (s *Store) List() []Preset {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Preset, len(s.presets))
	copy(out, s.presets)
	return out
}

// Get returns one preset by id.
func (s *Store) Get(id string) (Preset, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, p := range s.presets {
		if p.ID == id {
			return p, nil
		}
	}
	return Preset{}, ErrNotFound
}

// Create adds a preset and returns it with ID and timestamps filled in.
func (s *Store) Create(p Preset) (Preset, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p.ID = newID()
	p.CreatedAt = time.Now()
	p.UpdatedAt = p.CreatedAt
	s.presets = append(s.presets, p)
	return p, s.save()
}

// Update replaces name/icon/color/settings of an existing preset.
func (s *Store) Update(id string, p Preset) (Preset, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.presets {
		if s.presets[i].ID == id {
			p.ID = id
			p.CreatedAt = s.presets[i].CreatedAt
			p.UpdatedAt = time.Now()
			s.presets[i] = p
			return p, s.save()
		}
	}
	return Preset{}, ErrNotFound
}

// Delete removes a preset.
func (s *Store) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.presets {
		if s.presets[i].ID == id {
			s.presets = append(s.presets[:i], s.presets[i+1:]...)
			return s.save()
		}
	}
	return ErrNotFound
}

// Ordered returns settings in a safe apply order: the color preset first
// (selecting a preset can overwrite gains), then everything else by code.
func Ordered(settings []Setting) []Setting {
	out := append([]Setting(nil), settings...)
	sort.SliceStable(out, func(i, j int) bool {
		pi, pj := out[i].Code == 0x14, out[j].Code == 0x14
		if pi != pj {
			return pi
		}
		return out[i].Code < out[j].Code
	})
	return out
}
