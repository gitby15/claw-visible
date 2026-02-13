import path from "path";
import { scanAgents, watchSessionsMeta } from "./agent";
import { parseSessionsMeta } from "./session-meta";
import { watchSessionLog } from "./session-log";
import { AgentStateTracker } from "./agent-state";
import type { Agent } from "./agent";
import type { SessionLogEntry } from "./session-log";
import type { SessionState, AgentOverallState } from "./agent-state";

export type EntryHandler = (
  agentName: string,
  sessionName: string,
  entries: SessionLogEntry[],
  sessionState: SessionState,
  agentState: AgentOverallState,
) => void;

export interface AgentSessionInfo {
  agentName: string;
  sessionName: string;
  sessionKey: string;
  state: SessionState;
}

export interface AgentSnapshot {
  name: string;
  state: AgentOverallState;
  sessions: AgentSessionInfo[];
}

export interface AgentWatcher {
  getSnapshot(): AgentSnapshot[];
  stop(): void;
}

export function startAgentWatcher(onEntries?: EntryHandler): AgentWatcher {
  const sessionWatchers = new Map<string, { file: string; stop: () => void }>();
  const cleanups: (() => void)[] = [];
  const tracker = new AgentStateTracker();

  function syncSessions(agent: Agent, metaPath: string) {
    for (const session of parseSessionsMeta(metaPath)) {
      if (!session.sessionFile) continue;

      tracker.register(agent.name, session.key);

      const existing = sessionWatchers.get(session.key);
      if (existing?.file === session.sessionFile) continue;

      existing?.stop();

      const stop = watchSessionLog(session.sessionFile, (entries) => {
        tracker.process(session.key, entries);
        onEntries?.(
          agent.name,
          session.sessionName,
          entries,
          tracker.getSessionState(session.key),
          tracker.getOverallState(agent.name),
        );
      });

      sessionWatchers.set(session.key, { file: session.sessionFile, stop });
    }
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
      return agents.map((agent) => ({
        name: agent.name,
        state: tracker.getOverallState(agent.name),
        sessions: tracker.getSessionKeys(agent.name).map((key) => {
          const [, agentName = "", sessionName = ""] = key.split(":");
          return {
            agentName,
            sessionName,
            sessionKey: key,
            state: tracker.getSessionState(key),
          };
        }),
      }));
    },
    stop() {
      cleanups.forEach((fn) => fn());
      sessionWatchers.forEach((s) => s.stop());
      sessionWatchers.clear();
      tracker.clear();
    },
  };
}

export type { Agent } from "./agent";
export type { SessionMeta, SessionOrigin } from "./session-meta";
export type { SessionLogEntry, LogNode, ContentBlock, TextBlock, ThinkingBlock, ToolCallBlock, ImageBlock, MessageEntry } from "./session-log";
export type { SessionState, AgentOverallState } from "./agent-state";
export { buildLogTree } from "./session-log";
