import type { AgentWatcher } from "../agent";

export function sessionRoutes(watcher: AgentWatcher) {
  return {
    "/api/session": {
      GET: (req: Request) => {
        const key = new URL(req.url).searchParams.get("key");
        if (!key) return Response.json({ error: "missing key" }, { status: 400 });
        for (const agent of watcher.getSnapshot()) {
          const session = agent.sessions.find((s) => s.sessionKey === key);
          if (session) {
            return Response.json({
              ...session,
              agentEmoji: agent.emoji,
              agentSkills: agent.skills,
              agentTools: agent.tools,
              recentLogs: watcher.getSessionLogs(key),
            });
          }
        }
        return Response.json({ error: "session not found" }, { status: 404 });
      },
    },
  };
}
