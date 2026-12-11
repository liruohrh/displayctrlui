package ddc

import (
	"context"
	"fmt"
	"strconv"
	"sync"
	"time"
)

// Client is a high-level, concurrency-safe DDC client. All ddcutil invocations
// are serialized because the I2C bus cannot service parallel transactions.
type Client struct {
	runner  Runner
	mu      sync.Mutex
	Timeout time.Duration
}

func NewClient(r Runner) *Client {
	return &Client{runner: r, Timeout: 15 * time.Second}
}

func (c *Client) run(ctx context.Context, args ...string) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, c.Timeout)
	defer cancel()
	return c.runner.Run(ctx, args...)
}

func busArgs(bus int, args ...string) []string {
	return append([]string{"--bus", strconv.Itoa(bus)}, args...)
}

// Detect lists connected DDC-capable displays.
func (c *Client) Detect(ctx context.Context) ([]Display, error) {
	out, err := c.run(ctx, "detect", "--terse")
	ds := ParseDetect(out)
	if err != nil && len(ds) == 0 {
		return nil, err
	}
	return ds, nil
}

// Capabilities reads and parses the capabilities string of a display.
func (c *Client) Capabilities(ctx context.Context, bus int) (Capabilities, error) {
	out, err := c.run(ctx, busArgs(bus, "capabilities")...)
	caps := ParseCapabilities(out)
	if err != nil && len(caps.Features) == 0 {
		return caps, err
	}
	return caps, nil
}

// GetVCP reads several features in one ddcutil invocation. Features that
// fail individually are reported with Type "ERR" rather than as an error.
func (c *Client) GetVCP(ctx context.Context, bus int, codes ...int) (map[int]Value, error) {
	if len(codes) == 0 {
		return map[int]Value{}, nil
	}
	args := busArgs(bus, "getvcp")
	for _, code := range codes {
		args = append(args, fmt.Sprintf("%02X", code))
	}
	args = append(args, "--terse")
	out, err := c.run(ctx, args...)
	vals := ParseGetVCP(out)
	if err != nil && len(vals) == 0 {
		return nil, err
	}
	for _, code := range codes {
		if _, ok := vals[code]; !ok {
			vals[code] = Value{Code: code, Type: "ERR", Error: "无响应"}
		}
	}
	return vals, nil
}

// SetVCP writes a value to a feature.
func (c *Client) SetVCP(ctx context.Context, bus, code, value int) error {
	if code < 0 || code > 0xFF {
		return fmt.Errorf("非法的 VCP 代码 %d", code)
	}
	if value < 0 || value > 0xFFFF {
		return fmt.Errorf("非法的值 %d", value)
	}
	_, err := c.run(ctx, busArgs(bus, "setvcp", fmt.Sprintf("%02X", code), strconv.Itoa(value), "--noverify")...)
	return err
}

// SaveSettings asks the monitor to persist current settings (DDC command 0x0C).
func (c *Client) SaveSettings(ctx context.Context, bus int) error {
	_, err := c.run(ctx, busArgs(bus, "scs")...)
	return err
}
