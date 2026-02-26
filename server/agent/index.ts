import path from "path";
import { scanAgents, watchSessionsMeta } from "./agent";
import { parseSessionsMeta } from "./session-meta";
import { watchSessionLog, readLastLines } from "./session-log";
import { AgentStateTracker } from "./agent-state";
import { getAnimalEmoji } from "../animal-map";
import type {
  Agent,
  SessionMeta,
  SessionLogEntry,
  EntryHandler,
  AgentSessionInfo,
  AgentSnapshot,
  AgentWatcher,
} from "./types";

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

      // 初始化：从 jsonl 捞最后 50 行，避免刚打开 session 页面时为空
      const initialEntries = readLastLines(session.sessionFile, 50);
      if (initialEntries.length > 0) {
        appendToCache(session.key, initialEntries);
        tracker.process(session.key, initialEntries);
      }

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

    const latest = metas.reduce<SessionMeta | null>(
      (best, m) => (!best || m.updatedAt > best.updatedAt ? m : best),
      null,
    );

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

// Re-export all types from the central types module
export type {
  Agent,
  SessionMeta,
  SessionOrigin,
  SessionLogEntry,
  LogNode,
  ContentBlock,
  TextBlock,
  ThinkingBlock,
  ToolCallBlock,
  ImageBlock,
  MessageEntry,
  SessionEntry,
  MessageUsage,
  SessionState,
  AgentOverallState,
  TimerTransitionHandler,
  EntryHandler,
  AgentSessionInfo,
  AgentSnapshot,
  AgentWatcher,
} from "./types";

export { buildLogTree } from "./session-log";
