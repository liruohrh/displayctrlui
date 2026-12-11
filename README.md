# Display Control

本地 Web 界面，通过 DDC/CI 控制显示器（为 AOC 22B1H 调试过，其它支持 DDC/CI 的显示器同样可用）。
Go 后端调用 `ddcutil`，React + shadcn/ui 前端打包进单个二进制。

## 使用

```sh
make build                 # 构建前端 + Go 二进制
./displayctrlui --open     # 启动并打开 http://localhost:8765/
./displayctrlui --demo     # 演示模式：模拟显示器，不碰硬件
```

参数：`--addr`（默认 127.0.0.1:8765）、`--ddcutil`、`--sleep-multiplier`（如 0.5 可加快响应）、
`--presets`（默认 `~/.config/displayctrlui/presets.json`）。

需要 `ddcutil`，且当前用户能读写 `/dev/i2c-*`（`sudo usermod -aG i2c $USER` 或安装 ddcutil 的 udev 规则）。

## 功能

- **概览**：亮度 / 对比度 / 音量滑块（实时写入、自动合并）、色温预设、情景快捷切换、显示器信息与实时预览
- **色彩**：色温预设、RGB 增益、RGB 黑电平、恢复色彩默认
- **情景**：保存当前设置为情景，一键应用；应用后回读校验
- **输入与电源**：输入源切换（含 MCCS 标准代码与自定义代码）、电源模式、保存设置、各类恢复默认
- **高级**：能力表内全部 VCP 特性的原始值读写，以及任意 VCP 代码探测

## AOC 22B1H 的已知行为

- **sRGB 预设会锁定亮度、对比度和 RGB 增益**；其它色温预设锁定 RGB 增益（需「用户」预设）。
  被锁定的写入会被显示器静默忽略。界面在写入后回读校验，被拒时回滚、标记「已锁定」，并提供一键切换预设。
- 输入源回报值不可信（经 HDMI 连接时回报 0x00 / 0x02），能力表也只声明了 VGA/DVI。

## 开发

```sh
make dev-demo   # Go 演示后端 :8765 + Vite :5173（/api 代理）
make dev        # 同上，但连接真实显示器
make test       # go vet / go test -race / tsc / eslint
```

本地 API 只接受 loopback Host，非 GET 请求需带 `X-DisplayCtrl: 1` 头，以防其它网站跨站调用。
