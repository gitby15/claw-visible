---
description: Agent 监控系统架构与类型参考
globs: "server/**/*.ts"
alwaysApply: false
---

# Agent 监控系统开发指南

## 核心数据流

```
~/.openclaw/agents/*/sessions/sessions.json
        │  (fs.watch 监听变化)
        ▼
  parseSessionsMeta()  →  SessionMeta[]
        │
        ▼
  watchSessionLog()  ←  SessionMeta.sessionFile (*.jsonl)
        │  (增量读取，基于 byte offset)
        ▼
  SessionLogEntry[]  →  AgentStateTracker.process()
        │                       │
        ▼                       ▼
  EntryHandler 回调        SessionState / AgentOverallState
        │
        ▼
  WebSocket 广播  →  前端 ui/index.html
```

## 关键类型

### SessionLogEntry（discriminated union on `type`）

| type | 接口 | 说明 |
|------|------|------|
| `session` | SessionEntry | 会话生命周期事件 |
| `message` | MessageEntry | 核心：包含 role + content blocks |
| `thinking_level_change` | ThinkingLevelChangeEntry | thinking 级别变更 |
| `model_change` | ModelChangeEntry | 模型切换 |
| `custom` | CustomEntry | 自定义事件 |

### MessageEntry.message

- `role`: `"user"` / `"assistant"` / `"toolResult"`
- `content`: `ContentBlock[]`
- `stopReason`: `"stop"` / `"toolUse"` / 其他
- `usage`: `MessageUsage`（input/output/cache tokens + cost）

### ContentBlock（discriminated union on `type`）

| type | 接口 | 关键字段 |
|------|------|---------|
| `text` | TextBlock | `text: string` |
| `thinking` | ThinkingBlock | `thinking: string` |
| `toolCall` | ToolCallBlock | `name`, `arguments: Record<string, unknown>` |
| `image` | ImageBlock | `data`, `mimeType` |

### SessionMeta（来自 sessions.json）

每个会话的元数据：key, sessionId, sessionFile, updatedAt, origin (SessionOrigin), model, modelProvider, skills[], tools[], inputTokens, outputTokens, totalTokens, contextTokens。

### SessionState 状态机

```
         user msg
idle ─────────────► thinking
  ▲                   │
  │ 5s timeout        │ assistant(stop)
  │                   ▼
finished ◄──────── thinking
                      │
                      │ assistant(toolUse)
                      ▼
                  toolCalling
                      │
                      │ toolResult msg
                      ▼
                   thinking ──► ...
```

- `finished` 是 `stop` 后的缓冲态，5 秒后自动转 `idle`
- 新 entry 到来时会取消挂起的 finished→idle 定时器
- `AgentOverallState`：任一 session 不在 idle/finished 则 `busy`，否则 `waiting`

### AgentSnapshot（/api/agents 返回）

聚合自 SessionMeta[] + AgentStateTracker：
- name, state (AgentOverallState)
- sessions: AgentSessionInfo[]（每个 session 的 state、origin、model、tokens 等）
- totalSessions, lastActiveAt（max updatedAt）
- 汇总 inputTokens/outputTokens/totalTokens
- currentOrigin/currentModel/currentModelProvider（取最近活跃 session）
- skills/tools 并集（去重）

## 编排层 — server/agent/index.ts

`startAgentWatcher(onEntries?)` 是核心入口：
1. `scanAgents()` 扫描所有 agent 目录
2. 对每个 agent，解析 sessions.json 得到 SessionMeta[]
3. 对每个 session，用 `watchSessionLog()` 监听 JSONL 增量
4. 新 entry 经 `AgentStateTracker.process()` 推导状态
5. 通过 `onEntries` 回调通知调用者（server/index.ts 广播到 WebSocket）
6. `sessions.json` 变化时 `syncSessions()` 自动更新 watcher 映射

返回 `AgentWatcher { getSnapshot(), stop() }`。

## WebSocket 消息格式

服务端推送：
```json
{
  "agentName": "main",
  "sessionName": "feishu:group:xxx",
  "sessionKey": "agent:main:feishu:group:xxx",
  "entries": [/* SessionLogEntry[] */],
  "sessionState": "thinking",
  "agentState": "busy"
}
```

## 前端 — ui/index.html

- 单文件 HTML（CSS + JS 内联）
- `sessionLogs` Map 累积 WS 推送的 MessageEntry
- 每个 session 行可展开查看实时对话日志
- 渲染 text/thinking/toolCall/toolResult 四种 content block
- `expandedSessions` Set 跨渲染保持展开状态

## 扩展建议

- 添加新的 ContentBlock 类型：在 session-log.ts 添加接口 + 加入 ContentBlock union，然后在前端 `renderContentBlock()` 添加对应分支
- 添加新的 SessionState：在 agent-state.ts 的类型和 `deriveSessionState()` 中添加，检查 `deriveOverallState()` 是否需要调整
- 添加新的 AgentSnapshot 字段：在 session-meta.ts 解析源数据，在 index.ts 的 `buildAgentSnapshot()` 中聚合，前端 `renderAgents()` 中展示
