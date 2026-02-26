import type { AgentWatcher } from "../agent";

export function agentsRoutes(watcher: AgentWatcher) {
  return {
    "/api/agents": {
      GET: () => Response.json(watcher.getSnapshot()),
    },
  };
}
