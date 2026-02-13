---
description: claw-cartoon 项目规范与上下文
globs: "*.ts, *.tsx, *.html, *.css, *.js, *.jsx, package.json"
alwaysApply: true
---

# claw-cartoon

OpenClaw Agent 实时监控面板。监听 `~/.openclaw/agents/` 下的 agent 会话文件，解析日志，追踪状态，通过 WebSocket 向 Web 前端推送实时更新。

## 启动

```sh
bun --hot ./index.ts
```

- HTTP / WS 服务端口 3009
- 前端入口 http://localhost:3009/ui
- API: GET /api/agents（快照）、WS /ws（实时推送）

## 项目结构

```
index.ts                        # 入口，调用 startServer()
server/
  index.ts                      # Bun.serve() — HTTP 路由 + WebSocket + 静态文件
  agent/
    agent.ts                    # Agent 接口、scanAgents()、watchSessionsMeta()
    session-meta.ts             # SessionMeta 类型 + parseSessionsMeta()
    session-log.ts              # SessionLogEntry 类型体系 + watchSessionLog() 增量读取 JSONL
    agent-state.ts              # SessionState 状态机 + AgentStateTracker（含 finished→idle 定时器）
    index.ts                    # 编排层：startAgentWatcher()、AgentSnapshot、AgentSessionInfo
ui/
  index.html                    # 前端（CSS + JS 内联），会话日志面板
```

## 数据来源

OpenClaw 在 `~/.openclaw/agents/<name>/` 下存储数据：
- `sessions/sessions.json` — 所有会话的元数据（origin、model、tokens、skills、tools 等）
- `sessions/<uuid>.jsonl` — 会话日志，每行一个 JSON（SessionLogEntry）

## Bun 规范

- 使用 `Bun.serve()` 提供 HTTP + WebSocket，不用 express
- 使用 `fs.watch` 监听文件变化（Bun 兼容 Node.js fs API）
- 使用 `bun install` / `bun test` / `bun run`
- 不使用 dotenv（Bun 自动加载 .env）
- 前端目前是纯 HTML + 内联 JS/CSS，通过 Bun 静态文件服务

## 代码风格

- TypeScript strict，类型定义与实现分离
- 使用 discriminated union 建模 SessionLogEntry 和 ContentBlock
- 文件内按 `// === 类型 ===` / `// === 方法 ===` 分区
- 中文注释
