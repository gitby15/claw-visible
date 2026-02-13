import path from "path";
import { scanAgents, watchSessionsMeta } from "./agent";
import { parseSessionsMeta } from "./session-meta";
import { watchSessionLog } from "./session-log";
import type { Agent } from "./agent";
import type { SessionLogEntry } from "./session-log";

export type EntryHandler = (agentName: string, sessionName: string, entries: SessionLogEntry[]) => void;

export function startAgentWatcher(onEntries?: EntryHandler) {
  // session key -> { file, stop }
  const sessionWatchers = new Map<string, { file: string; stop: () => void }>();
  const cleanups: (() => void)[] = [];

  function syncSessions(agent: Agent, metaPath: string) {
    for (const session of parseSessionsMeta(metaPath)) {
      if (!session.sessionFile) continue;

      const existing = sessionWatchers.get(session.key);
      if (existing?.file === session.sessionFile) continue;

      existing?.stop();

      const stop = watchSessionLog(session.sessionFile, (entries) => {
        onEntries?.(agent.name, session.sessionName, entries);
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

  return () => {
    cleanups.forEach((fn) => fn());
    sessionWatchers.forEach((s) => s.stop());
    sessionWatchers.clear();
  };
}

export type { Agent } from "./agent";
export type { SessionMeta, SessionOrigin } from "./session-meta";
export type { SessionLogEntry, LogNode, ContentBlock, TextBlock, ThinkingBlock, ToolCallBlock, ImageBlock, MessageEntry } from "./session-log";
export { buildLogTree } from "./session-log";
