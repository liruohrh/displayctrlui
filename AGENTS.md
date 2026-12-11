# Display Control

本地 Web 界面，通过 DDC/CI 控制显示器。Go 后端调用 `ddcutil`（不链接 libddcutil、不用 cgo），React + shadcn/ui 前端由 `web/embed.go` 打包进单个二进制。用法、功能见 [README.md](README.md)，提交规范见 [CONVENTIONS.md](CONVENTIONS.md)。

## 目录

```text
main.go               启动参数、监听、--demo
internal/ddc/         Runner（exec ddcutil）、Client（全局串行）、解析、Coalescer（写入合并）、FakeRunner（模拟 AOC 22B1H）
internal/api/         HTTP 接口、Host 与请求头校验、静态文件
internal/store/       情景 JSON 存储（~/.config/displayctrlui/presets.json）
web/src/lib/          api.ts（接口、按功能的写入队列）、vcp.ts（代码、中文名、格式化）、locks.ts（锁定记录）
web/src/hooks/        display.tsx（显示器上下文、useVcpControl、回读校验）、presets.ts
web/src/pages/        概览、色彩、情景、输入与电源、高级
web/src/components/ui shadcn 生成的组件（base-ui，style base-nova），用 `pnpm dlx shadcn@latest add` 加，不手写
```

## 命令

```sh
make test       # go vet、go test -race、tsc、eslint，改完都要过
make build      # 前端 + 二进制
make dev-demo   # 模拟显示器开发：Go :8765 + Vite :5173
./displayctrlui --demo --addr 127.0.0.1:<端口>   # 起一个独立实例做界面检查，用完关掉
```

## 规范

- 除非说要 commit，否则不自主 commit；commit 时只提交自己改的文件（可能有多个 agent 并行改）。一次改了很多不同的东西就分成多个提交。
- **提交信息不加 agent 署名**：不写 `Co-Authored-By: Claude …`，也不写「🤖 Generated with …」之类的行。署名用仓库的 git 配置，不改。
- 回复用简体中文；命令、报错原文、代码标识符照原样。
- 经验和踩过的坑写进项目（本文件、README），不只记在 agent 自己的记忆里。
- 界面改动用 `--demo` 实例加 playwright-cli 截图检查，深浅两种主题都看。

## 真实显示器

- 所有 ddcutil 调用都经过 `ddc.Client` 的锁串行执行：I²C 不能并发，不要在别处直接 exec ddcutil。
- 在真机上验证只做可还原的改动（亮度、音量这类），先记下原值，验证完改回去并回读确认。**不要在真机上实际触发**输入源切换、关闭电源、恢复出厂：切走输入或关机后可能无法再通过 DDC 恢复，只验证确认对话框。
- AOC 22B1H 的固件行为（改模拟器、加功能前先看）：
  - sRGB 预设锁定亮度、对比度、RGB 增益；其它色温预设锁定 RGB 增益（要「用户」预设）。被锁定的写入**静默忽略**，`setvcp --noverify` 照样返回成功，只能回读发现。所以前端写入后回读（`verifyWrite`），情景应用后后端回读（`Server.verify`）。`FakeRunner` 模拟了同样的锁定，测试里要先切预设再改亮度。
  - 输入源回报值不可信：经 HDMI 连接时回报 0x00 或 0x02，能力表只声明了 VGA-1、DVI-1。输入源和电源不做回读校验。
  - 单次 ddcutil 调用约 0.3 秒，批量 `getvcp` 读全部特性约 3 秒。
