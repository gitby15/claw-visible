import path from "path";
import { scanAgents, watchSessionsMeta } from "./agent";
import { parseSessionsMeta } from "./session-meta";
import { watchSessionLog } from "./session-log";
import { AgentStateTracker } from "./agent-state";
import { getAnimalEmoji } from "../animal-map";
import type { Agent } from "./agent";
import type { SessionMeta, SessionOrigin } from "./session-meta";
import type { SessionLogEntry } from "./session-log";
import type { SessionState, AgentOverallState } from "./agent-state";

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

const LOG_CACHE_SIZE = 100;

export function startAgentWatcher(onEntries?: EntryHandler): AgentWatcher {
  const sessionWatchers = new Map<string, { file: string; stop: () => void }>();
  const cleanups: (() => void)[] = [];

  /** 每个 session 缓存最近 LOG_CACHE_SIZE 条日志（先进先出） */
  const logCache = new Map<string, SessionLogEntry[]>();

  function appendToCache(sessionKey: string, entries: SessionLogEntry[]) {
    let buf = logCache.get(sessionKey);
    if (!buf) {
      buf = [];
      logCache.set(sessionKey, buf);
    }
    buf.push(...entries);
    // FIFO：超出上限时裁剪掉最旧的
    if (buf.length > LOG_CACHE_SIZE) {
      buf.splice(0, buf.length - LOG_CACHE_SIZE);
    }
  }

  // finished -> idle 定时器触发时，广播空 entries 通知前端状态变更
  const tracker = new AgentStateTracker((sessionKey, sessionState, agentName, agentState) => {
    const [, , sessionName = ""] = sessionKey.split(":");
    onEntries?.(agentName, sessionName, sessionKey, [], sessionState, agentState);
  });

  /** 每个 agent 当前解析到的 SessionMeta 列表 */
  const agentMetas = new Map<string, SessionMeta[]>();

  function syncSessions(agent: Agent, metaPath: string) {
    const metas = parseSessionsMeta(metaPath);
    agentMetas.set(agent.name, metas);

    for (const session of metas) {
      if (!session.sessionFile) continue;

      tracker.register(agent.name, session.key);

      const existing = sessionWatchers.get(session.key);
      if (existing?.file === session.sessionFile) continue;

      existing?.stop();

      const stop = watchSessionLog(session.sessionFile, (entries) => {
        appendToCache(session.key, entries);
        tracker.process(session.key, entries);
        onEntries?.(
          agent.name,
          session.sessionName,
          session.key,
          entries,
          tracker.getSessionState(session.key),
          tracker.getOverallState(agent.name),
        );
      });

      sessionWatchers.set(session.key, { file: session.sessionFile, stop });
    }
  }

  function buildSessionInfo(meta: SessionMeta): AgentSessionInfo {
    return {
      agentName: meta.agentName,
      sessionName: meta.sessionName,
      sessionKey: meta.key,
      state: tracker.getSessionState(meta.key),
      emoji: getAnimalEmoji(meta.agentName),
      origin: meta.origin,
      model: meta.model,
      modelProvider: meta.modelProvider,
      skills: meta.skills,
      tools: meta.tools,
      inputTokens: meta.inputTokens,
      outputTokens: meta.outputTokens,
      totalTokens: meta.totalTokens,
      updatedAt: meta.updatedAt,
    };
  }

  function buildAgentSnapshot(agent: Agent): AgentSnapshot {
    const metas = agentMetas.get(agent.name) ?? [];
    const sessions = metas.map(buildSessionInfo);

    // 找最新活跃的 session
    const latest = metas.reduce<SessionMeta | null>(
      (best, m) => (!best || m.updatedAt > best.updatedAt ? m : best),
      null,
    );

    // skills / tools 去重并集
    const skillMap = new Map<string, { name: string; description?: string }>();
    const toolSet = new Set<string>();
    for (const m of metas) {
      for (const s of m.skills) skillMap.set(s.name, s);
      for (const t of m.tools) toolSet.add(t.name);
    }

    return {
      name: agent.name,
      state: tracker.getOverallState(agent.name),
      sessions,
      totalSessions: sessions.length,
      lastActiveAt: latest?.updatedAt ?? 0,
      inputTokens: metas.reduce((sum, m) => sum + m.inputTokens, 0),
      outputTokens: metas.reduce((sum, m) => sum + m.outputTokens, 0),
      totalTokens: metas.reduce((sum, m) => sum + m.totalTokens, 0),
      currentOrigin: latest?.origin.label ?? "",
      currentModel: latest?.model ?? "",
      currentModelProvider: latest?.modelProvider ?? "",
      skills: Array.from(skillMap.values()),
      tools: Array.from(toolSet).map((name) => ({ name })),
      emoji: getAnimalEmoji(agent.name),
    };
  }

  const agents = scanAgents();
  console.log(`[AgentWatcher] Found ${agents.length} agent(s)`);

  for (const agent of agents) {
    const metaPath = path.join(agent.path, "sessions", "sessions.json");
    syncSessions(agent, metaPath);
    cleanups.push(
      watchSessionsMeta(agent, () => syncSessions(agent, metaPath)),
    );
  }

  console.log(`[AgentWatcher] Watching ${sessionWatchers.size} session(s).\n`);

  return {
    getSnapshot() {
      return agents.map(buildAgentSnapshot);
    },
    getSessionLogs(sessionKey: string): SessionLogEntry[] {
      return logCache.get(sessionKey) ?? [];
    },
    stop() {
      cleanups.forEach((fn) => fn());
      sessionWatchers.forEach((s) => s.stop());
      sessionWatchers.clear();
      logCache.clear();
      tracker.clear();
    },
  };
}

export type { Agent } from "./agent";
export type { SessionMeta, SessionOrigin } from "./session-meta";
export type { SessionLogEntry, LogNode, ContentBlock, TextBlock, ThinkingBlock, ToolCallBlock, ImageBlock, MessageEntry } from "./session-log";
export type { SessionState, AgentOverallState } from "./agent-state";
export { buildLogTree } from "./session-log";
