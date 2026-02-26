// =====================================================================
// server/agent 模块的所有类型定义
// =====================================================================

// ---- Agent ----

export interface Agent {
  /** agent 名称（目录名） */
  name: string;
  /** agent 目录绝对路径 */
  path: string;
}

// ---- Session Meta ----

export interface SessionOrigin {
  label: string;
  provider: string;
  surface: string;
  chatType: string;
  from: string;
  to: string;
  accountId: string;
}

export interface SessionMeta {
  /** session key，格式 agent:[agent-name]:[session-name] */
  key: string;
  agentName: string;
  sessionName: string;
  sessionId: string;
  /** 对应的 jsonl 会话日志文件路径 */
  sessionFile: string;
  updatedAt: number;
  origin: SessionOrigin;
  skills: { name: string; description?: string }[];
  tools: { name: string }[];
  model: string;
  modelProvider: string;
  /** 输入 token 数 */
  inputTokens: number;
  /** 输出 token 数 */
  outputTokens: number;
  /** 总 token 数 */
  totalTokens: number;
  /** 上下文窗口大小 */
  contextTokens: number;
}

// ---- Session Log: Content Blocks ----

export interface TextBlock {
  type: "text";
  text: string;
}

export interface ThinkingBlock {
  type: "thinking";
  thinking: string;
  thinkingSignature?: string;
}

export interface ToolCallBlock {
  type: "toolCall";
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ImageBlock {
  type: "image";
  data: string;
  mimeType: string;
}

export type ContentBlock =
  | TextBlock
  | ThinkingBlock
  | ToolCallBlock
  | ImageBlock;

// ---- Session Log: Entries ----

interface BaseLogEntry {
  id: string;
  parentId: string | null;
  timestamp: string;
}

export interface SessionEntry extends BaseLogEntry {
  type: "session";
  version: number;
  cwd: string;
}

export interface MessageUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  cost: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    total: number;
  };
}

export interface MessageEntry extends BaseLogEntry {
  type: "message";
  message: {
    role: "user" | "assistant" | "toolResult";
    content: ContentBlock[];
    api?: string;
    provider?: string;
    model?: string;
    usage?: MessageUsage;
    stopReason?: "stop" | "toolUse" | (string & {});
    timestamp: number;
  };
}

export interface ThinkingLevelChangeEntry extends BaseLogEntry {
  type: "thinking_level_change";
  thinkingLevel: "off" | "low" | "medium" | "high";
}

export interface ModelChangeEntry extends BaseLogEntry {
  type: "model_change";
  provider: string;
  modelId: string;
}

export interface CustomEntry extends BaseLogEntry {
  type: "custom";
  customType: string;
  data: Record<string, unknown>;
}

export type SessionLogEntry =
  | SessionEntry
  | MessageEntry
  | ThinkingLevelChangeEntry
  | ModelChangeEntry
  | CustomEntry;

// ---- Log Tree ----

export interface LogNode {
  entry: SessionLogEntry;
  children: LogNode[];
}

// ---- Agent State ----

/** Session 维度的状态 */
export type SessionState =
  | "idle"
  | "finished"
  | "thinking"
  | "toolCalling"
  | "waitingToolResult"
  | "error";

/** Agent 整体状态 */
export type AgentOverallState = "waiting" | "busy";

/** 当 finished -> idle 定时器触发时的回调 */
export type TimerTransitionHandler = (
  sessionKey: string,
  sessionState: SessionState,
  agentName: string,
  agentState: AgentOverallState,
) => void;

// ---- Orchestration (index.ts) ----

export type EntryHandler = (
  agentName: string,
  sessionName: string,
  sessionKey: string,
  entries: SessionLogEntry[],
  sessionState: SessionState,
  agentState: AgentOverallState,
) => void;

export interface AgentSessionInfo {
  agentName: string;
  sessionName: string;
  sessionKey: string;
  state: SessionState;
  emoji: string;
  origin: SessionOrigin;
  model: string;
  modelProvider: string;
  skills: { name: string; description?: string }[];
  tools: { name: string }[];
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  updatedAt: number;
}

export interface AgentSnapshot {
  name: string;
  state: AgentOverallState;
  sessions: AgentSessionInfo[];
  /** 会话总数 */
  totalSessions: number;
  /** 最后活跃时间（所有 session 中最大的 updatedAt） */
  lastActiveAt: number;
  /** 所有 session 汇总的 token 用量 */
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** 当前用户（最新活跃 session 的 origin.label） */
  currentOrigin: string;
  /** 当前模型 */
  currentModel: string;
  /** 当前模型提供商 */
  currentModelProvider: string;
  /** 所有 session 的 skills 并集 */
  skills: { name: string; description?: string }[];
  /** 所有 session 的 tools 并集 */
  tools: { name: string }[];
  /** 动物 emoji */
  emoji: string;
}

export interface AgentWatcher {
  getSnapshot(): AgentSnapshot[];
  /** 获取某个 session 缓存的最近 N 条日志 */
  getSessionLogs(sessionKey: string): SessionLogEntry[];
  stop(): void;
}
