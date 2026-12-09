#!/usr/bin/env bash
# chat 构建入口：只产出代理模式 dist/，镜像由 tekton node-build 的 kaniko task 用 Dockerfile.runtime 打。
set -euo pipefail
pnpm install --frozen-lockfile
pnpm build:proxy
