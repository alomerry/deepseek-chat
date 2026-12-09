# CHANGELOG

## 2026-12-09

### fix(build)：运行时基础镜像改用华为云 SWR 镜像源

- **问题**：Tekton `node-build` 的 kaniko 步骤不读取 k3s `registries.yaml` 的 docker.io mirror，`FROM nginx:1.27-alpine` 会直连 Docker Hub；构建节点 `work-gpu-node` 的 `index.docker.io` DNS 被污染（解析到 `162.125.80.5` 等异常 IP），docker-build 阶段报 `connection refused`，镜像未推送（构建 ID `tynaeei`，DB build 882）。
- **修复**：`Dockerfile.runtime` 的 `FROM` 改为 `swr.cn-north-4.myhuaweicloud.com/ddn-k8s/docker.io/library/nginx:1.27-alpine`（与 `mix` 同源镜像路径），绕开 Docker Hub。镜像内容与 `nginx:1.27-alpine` 一致，运行时行为不变。

## 2026-12-07

### reading-ask-ai：双构建模式 + sipad 内嵌启动 + 同源代理

- **构建开关**：`rspack.config.ts` 模块级读取 `BUILD_MODE=proxy`（与 `dev` 同构），注入 `__PROXY_MODE__`；代理模式下 `__API_ORIGIN__` 为空串，请求路径仍为 `/anthropic/v1/messages`。默认 `pnpm build` 与 GitHub Pages 行为不变，新增 `pnpm build:proxy`（仅 `BUILD_MODE=proxy pnpm build`，构建命令单一真源）。
- **鉴权**：新增 `src/services/runtime.ts`，sipad token 仅存模块内存（刷新即失效）；代理模式 `ensureApiKey()` 直接放行，设置页不再展示 Key 输入，改为「由 sipad 代理提供」；请求自动带 `X-Access-Token`，不再带 `x-api-key`。
- **sipad 启动**：新增 `src/services/embed/launch.ts`，解析 `#sipad=1&token=…&q=…&theme=…&lang=…&embed=1&autosend=1` 后立即 `history.replaceState` 清除 fragment；初始化完成后自动新建会话并发送 `q`。无 token 展示「请从 sipad 阅读器打开」引导，不渲染输入框。
- **embed 界面**：隐藏完整侧栏、设置入口、附件、语音、联网搜索与朗读；保留历史抽屉、停止、重新生成、复制、深度思考开关；桌面宽屏也使用紧凑顶栏与历史抽屉。默认 `deepseek-flash`、深度思考开启，主题/语言跟随启动参数。
- **错误文案**：代理模式 `401` →「登录已过期，请回 sipad 重新打开」，`403` →「当前账号无 AI 使用权限」；断流提示可重新生成，5xx 沿用服务端文案。
- **部署产物**：`Dockerfile.runtime`（nginx 运行时，镜像自带 ca-certificates）+ `nginx/default.conf.template`（静态站点 + 仅 `POST /anthropic/v1/messages`、`auth_request` + 10s `proxy_cache`、SSE 关闭缓冲、清除客户端鉴权头（含 `X-API-Token`）与 `X-Internal-Gate` 并注入 `x-api-key`、上游 TLS 校验、按真实 IP `limit_req` 30r/min burst 5（`real_ip` 采信内网反代）、非 POST 返回 404、`client_max_body_size 256k`、严格同源 CSP（`FRAME_ANCESTORS` 环境变量控制 frame-ancestors，默认仅 `arch.alomerry.cn`））。

### reading-ask-ai 第 4 轮：首问幂等、embed 隔离与本机数据说明

- **首问自动发送幂等（A3/A4/A10）**：`launch.ts` 解析 `nonce`，用 `sessionStorage["sipad:nonce:"+nonce]` 去重；只有 `sendMessage` 返回 true 才置位，重试成功才算完成。发送前用新增的 `waitForReady()`（10s 超时）等待会话列表就绪，不再依赖固定 sleep；`initChat` 失败或 `sendMessage` 返回 false 时展示「首问未发送，点此重试」并复用同一条 `q`。无 `nonce` 的 URL 退化为每次加载发送一次。
- **fragment 清除（S12）**：`launch.ts` 先快照 hash、清除地址栏、再解析参数；`history.replaceState` 包 `try/catch`，受限 WebView 下回退清空 `location.hash`，任何异常都不会把 token 留在 URL 里。
- **embed 设置隔离（A21）**：`settings.ts` 新增 `writePreference()`，embed 模式下 `setThemePreference`/`setLocale`/`setSearch`/`setThinking` 只改内存，不写 localStorage，避免污染同源 standalone 的偏好。
- **代理模式与错误文案（A22/A23）**：`verifyApiKey()` 在代理模式直接放行，不再用 `GET /models`（会命中静态 `index.html` 返回 200 被误判）；附件上传的 401/403 不再误报成登录过期/无权限。
- **运行期开关约束（A24）**：`runtime.ts` 注明 `isEmbed()` 只允许首屏渲染前设置，组件不订阅它，因此不存在重渲染路径。
- **引导标题字号（A5）**：`App.module.css` 的 `.guideTitle` 改用实际存在的 `--dsw-font-family` 与显式 16px/600/26px，不再引用不存在的 `--dsw-font-l-strong-16`。
- **数据说明（S17）**：README 中英补充：sipad 集成的选中文本与问答上下文会发送至 DeepSeek，并留存于本机 IndexedDB，embed 行为一致；代理缓存说明同步为 10s。
