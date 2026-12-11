// Package ddc drives monitors over DDC/CI by executing the ddcutil CLI.
package ddc

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
)

// Runner executes a ddcutil invocation and returns its stdout.
// Implementations may return partial stdout together with an error.
type Runner interface {
	Run(ctx context.Context, args ...string) (string, error)
}

// ExecRunner runs the real ddcutil binary.
type ExecRunner struct {
	Bin       string   // defaults to "ddcutil"
	ExtraArgs []string // prepended to every invocation, e.g. --sleep-multiplier=.5
}

// ExecError describes a failed ddcutil invocation.
type ExecError struct {
	Args   []string
	Stdout string
	Stderr string
	Err    error
}

func (e *ExecError) Error() string {
	msg := strings.TrimSpace(e.Stderr)
	if msg == "" {
		msg = strings.TrimSpace(e.Stdout)
	}
	if msg == "" {
		msg = e.Err.Error()
	}
	return fmt.Sprintf("ddcutil %s: %s", strings.Join(e.Args, " "), msg)
}

func (e *ExecError) Unwrap() error { return e.Err }

// ErrNotInstalled is returned when the ddcutil binary cannot be found.
var ErrNotInstalled = errors.New("ddcutil 未安装或不在 PATH 中")

func (r *ExecRunner) Run(ctx context.Context, args ...string) (string, error) {
	bin := r.Bin
	if bin == "" {
		bin = "ddcutil"
	}
	full := append(append([]string{}, r.ExtraArgs...), args...)
	cmd := exec.CommandContext(ctx, bin, full...)
	var out, errb bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errb
	if err := cmd.Run(); err != nil {
		if errors.Is(err, exec.ErrNotFound) {
			return "", ErrNotInstalled
		}
		return out.String(), &ExecError{Args: full, Stdout: out.String(), Stderr: errb.String(), Err: err}
	}
	return out.String(), nil
}

// Hint returns a human-readable remediation hint for an error, or "".
func Hint(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, ErrNotInstalled) {
		return "请安装 ddcutil：sudo apt install ddcutil"
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "显示器响应超时，可能处于待机状态或 DDC/CI 在 OSD 中被关闭"
	}
	s := strings.ToLower(err.Error())
	switch {
	case strings.Contains(s, "permission denied"), strings.Contains(s, "eacces"):
		return "没有 /dev/i2c-* 访问权限：sudo usermod -aG i2c $USER 后重新登录，或安装 ddcutil 的 udev 规则"
	case strings.Contains(s, "no monitor"), strings.Contains(s, "display not found"), strings.Contains(s, "invalid display"):
		return "未找到显示器，请确认线缆连接且显示器 OSD 中已启用 DDC/CI"
	case strings.Contains(s, "unsupported"), strings.Contains(s, "not readable"):
		return "该显示器不支持此功能"
	}
	return ""
}
