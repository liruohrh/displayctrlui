// Command displayctrlui serves a local web UI for controlling monitors over DDC/CI.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"displayctrlui/internal/api"
	"displayctrlui/internal/ddc"
	"displayctrlui/internal/store"
	"displayctrlui/web"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8765", "监听地址（建议仅本机）")
	open := flag.Bool("open", false, "启动后在浏览器中打开")
	demo := flag.Bool("demo", false, "演示模式：使用模拟显示器，不访问真实硬件")
	bin := flag.String("ddcutil", "ddcutil", "ddcutil 可执行文件路径")
	sleepMul := flag.String("sleep-multiplier", "", "传给 ddcutil 的 --sleep-multiplier（如 0.5 可加快响应）")
	presets := flag.String("presets", store.DefaultPath(), "情景预设保存位置")
	flag.Parse()

	var runner ddc.Runner
	presetPath := *presets
	if *demo {
		runner = ddc.NewFakeRunner(250 * time.Millisecond)
		presetPath = "" // keep demo scenes in memory
	} else {
		er := &ddc.ExecRunner{Bin: *bin}
		if *sleepMul != "" {
			er.ExtraArgs = append(er.ExtraArgs, "--sleep-multiplier="+*sleepMul)
		}
		runner = er
	}

	st, err := store.Open(presetPath)
	if err != nil {
		log.Fatalf("加载情景预设失败 (%s): %v", presetPath, err)
	}

	srv := api.New(ddc.NewClient(runner), st, *demo)
	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatalf("监听 %s 失败: %v", *addr, err)
	}
	host, port, _ := net.SplitHostPort(ln.Addr().String())
	if host == "" || host == "::" || host == "0.0.0.0" || host == "127.0.0.1" {
		host = "localhost"
	}
	url := fmt.Sprintf("http://%s/", net.JoinHostPort(host, port))

	httpSrv := &http.Server{Handler: srv.Handler(web.Dist()), ReadHeaderTimeout: 10 * time.Second}
	mode := "真实硬件"
	if *demo {
		mode = "演示模式"
	}
	log.Printf("Display Control UI (%s) 已启动: %s", mode, url)
	if *open {
		go openBrowser(url)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(shutdownCtx)
	}()
	if err := httpSrv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func openBrowser(url string) {
	time.Sleep(200 * time.Millisecond)
	for _, c := range []string{"xdg-open", "open"} {
		if p, err := exec.LookPath(c); err == nil {
			if err := exec.Command(p, url).Start(); err != nil {
				log.Printf("无法打开浏览器: %v", err)
			}
			return
		}
	}
	log.Printf("请手动打开 %s", strings.TrimSpace(url))
}
