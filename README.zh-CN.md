# chat-demo

[English](README.md) | 简体中文

基于 DeepSeek API 的静态聊天示例。无需应用后端，浏览器直接请求配置的 API 服务。

点击 [在线体验](https://deepseek-ai.github.io/chat-demo/) 即可使用，也可以前往 [Releases](https://github.com/deepseek-ai/deepseek-chat-demo/releases) 下载压缩包，解压后双击 `index.html` 在本地使用，无需安装或构建。首次使用时，请在设置中填写 API Key。

## 运行

准备 Node.js 22.12+ 和 pnpm：

```sh
git clone https://github.com/deepseek-ai/chat-demo.git
cd chat-demo
pnpm install
pnpm dev
```

打开 http://localhost:8090 。

生成静态产物：

```sh
pnpm build
```

产物位于 `dist/`，可部署到静态服务器，也可直接打开 `dist/index.html`。直接打开时，浏览器和 API 服务需允许 `file://` 页面的存储与跨域请求。

## 功能

- 多会话、自动标题、重命名与删除；编辑提问、重新生成和切换消息分支。
- 流式回答、深度思考、智能搜索、链接阅读与来源引用；支持停止和符合条件的继续生成。
- 附件上传、粘贴与拖拽，语音输入和回复朗读；移动端录音时输入框首行显示实时频谱。
- Markdown、代码高亮、KaTeX 公式和 Mermaid 图表。
- 简体中文与英文、浅色与深色主题、移动端布局、位置设置、历史导入导出。

## 数据

API Key 和设置保存在浏览器 localStorage，会话及附件原件保存在 IndexedDB，本地数据按浏览器用户配置和站点源（origin）隔离。发送对话、上传附件和使用语音功能时，相应内容会提交给配置的 API 服务。sipad 阅读器集成中，选中文本与问答上下文会发送给 DeepSeek，并作为会话记录保存在本机 IndexedDB；embed 模式行为一致。

设置中的历史导入导出使用 ZIP 格式。导入会在确认并校验成功后替换全部本地会话和附件；导出包含会话与本地可用的图片原件，不包含 API Key、设置或非图片附件原件。格式与保留范围见[历史导入导出](src/services/chat/history/README.md)。

设置 → 数据管理 → 删除所有对话，会在确认后清空全部本地会话、附件原件和未发送的草稿，停止正在生成的回复并回到新对话。API Key 和其他设置保留，已上传到 API 服务的文件不受影响。

## 开发

| 命令               | 用途                           |
| ------------------ | ------------------------------ |
| `pnpm dev`         | 启动开发服务器                 |
| `pnpm build`       | 构建 standalone 产物到 `dist/` |
| `pnpm build:proxy` | 构建同源代理产物到 `dist/`     |
| `pnpm type`        | TypeScript 类型检查            |
| `pnpm lint`        | oxlint 检查                    |
| `pnpm format`      | oxfmt 格式化                   |

[rspack.config.ts](rspack.config.ts) 默认连接 `https://api.deepseek.com`。`createConfig({ apiOrigin, devServer })` 支持自定义 API 地址和开发服务器代理。

## 代理模式（chat.alomerry.cn）

默认 `pnpm build` 行为完全不变，standalone demo 仍由浏览器直接携带 API Key 访问。设置 `BUILD_MODE=proxy` 或执行 `pnpm build:proxy` 生成 sipad 阅读器使用的同源代理产物：

- API 基址为空串，请求路径仍为 `/anthropic/v1/messages`。
- 不要求也不保存 API Key；每个请求自动携带 fragment 中的 `X-Access-Token`，token 只在内存中，刷新即失效。
- 页面解析 `#sipad=1&token=…&q=…&theme=dark|light&lang=zh-CN&embed=1&autosend=1&nonce=…`，先快照 hash、清 fragment 再取值（`try/catch` 包裹，`replaceState` 不可用时回退清空 hash），初始化完成后自动发送 `q`。
- `nonce` 用于自动发送去重：仅当 `sendMessage` 返回 true 才写入 `sessionStorage["sipad:nonce:"+nonce]`，iframe/WebView reload 不会重复提问；发送失败不置位，界面展示「首问未发送，点此重试」并复用同一条 `q`。
- `embed=1` 隐藏完整侧栏、设置入口、附件、语音与联网搜索；保留历史抽屉、停止、重新生成、复制和深度思考开关。默认模型 `deepseek-flash`，深度思考默认开启。启动参数里的主题、语言、思考与搜索只影响本次会话，不写入 localStorage。
- 无 token 时展示「请从 sipad 阅读器打开」引导，不渲染可发送输入；`401` 提示登录已过期，`403` 提示无 AI 使用权限。

### 部署运行时镜像

```sh
pnpm install --frozen-lockfile && pnpm build:proxy
docker build -f Dockerfile.runtime -t chat-proxy .
docker run -p 8080:80 \
  -e DEEPSEEK_API_KEY=sk-... \
  -e AUTH_UPSTREAM=http://homelab-backend-openapi.homelab.svc.cluster.local:8091 \
  chat-proxy
```

`Dockerfile.runtime` 用 nginx 托管 `dist/`，启动时渲染 [`nginx/default.conf.template`](nginx/default.conf.template)。只代理 `POST /anthropic/v1/messages` 到 `https://api.deepseek.com`，转发前清除客户端 `Authorization` / `X-Access-Token` 并注入 `DEEPSEEK_API_KEY`；`auth_request` 通过 `${AUTH_UPSTREAM}/v0/account/users?page=1&size=1` 校验 token，并用 `proxy_cache` 缓存 10 秒。其余 `/anthropic/*` 一律 404，SSE 关闭缓冲、读超时 300 秒。

`AUTH_UPSTREAM` 默认指向集群内 openapi Service，结尾不要带斜杠；`DEEPSEEK_API_KEY` 必须由 k8s Secret 注入。

聊天默认使用 `deepseek-flash`，通过 Anthropic 兼容的 Messages / Files API 通信；语音使用 ASR / TTS 接口。请求使用搜索、链接阅读、标题和 `latest_reminder` 等扩展，接入服务需支持相应能力。附件实际支持的格式以服务端校验为准。

```text
src/
  app/                 应用布局、主题与全局样式
  components/          聊天、设置、Markdown 等界面组件
  i18n/                中英文文案
  services/
    api/               API 请求、SSE 与协议类型
    chat/              会话、消息分支、本地存储与历史导入导出
    embed/             sipad fragment 启动参数与内嵌模式
    markdown/          Markdown 解析、代码高亮与图表
    speech/            录音与朗读
  utils/               通用工具
```

## 许可证

[MIT](LICENSE)。构建会将许可证复制到 `dist/LICENSE`，分发时请一并保留；第三方依赖遵循各自的许可证。
