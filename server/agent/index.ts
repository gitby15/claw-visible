import path from "path";
import { scanAgents, watchSessionsMeta } from "./agent";
import { parseSessionsMeta } from "./session-meta";
import { watchSessionLog } from "./session-log";
import type { Agent } from "./agent";
import type { SessionLogEntry } from "./session-log";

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
      console.log(`\n[${agent.name}/${session.sessionName}] +${entries.length} new entries:`);
      for (const entry of entries) logEntry(entry);
    });

    sessionWatchers.set(session.key, { file: session.sessionFile, stop });
  }
}

function logEntry(entry: SessionLogEntry) {
  switch (entry.type) {
    case "message": {
      const text = entry.message.content
        .filter((b) => b.type === "text" && b.text)
        .map((b) => b.text)
        .join("\n");
      if (text) console.log(`  [${entry.message.role}] ${text}`);
      break;
    }
    case "session":
      console.log(`  [session] id=${entry.id}`);
      break;
    case "model_change":
      console.log(`  [model] ${entry.provider}/${entry.modelId}`);
      break;
    case "thinking_level_change":
      console.log(`  [thinking] ${entry.thinkingLevel}`);
      break;
    case "custom":
      console.log(`  [custom] ${entry.customType}`);
      break;
  }
}

export function startAgentWatcher() {
  const agents = scanAgents();
  console.log(`[AgentWatcher] Found ${agents.length} agent(s)`);

  for (const agent of agents) {
    const metaPath = path.join(agent.path, "sessions", "sessions.json");
    syncSessions(agent, metaPath);
    cleanups.push(watchSessionsMeta(agent, () => syncSessions(agent, metaPath)));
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
export type { SessionLogEntry } from "./session-log";
