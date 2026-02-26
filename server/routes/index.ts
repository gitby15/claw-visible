import type { AgentWatcher } from "../agent";
import { agentsRoutes } from "./agents";
import { sessionRoutes } from "./session";
import { uiRoutes } from "./ui";

export type Routes = Record<
  string,
  { GET?: (req: Request) => Response | Promise<Response> }
>;

export function createRoutes(watcher: AgentWatcher, uiDir: string): Routes {
  return {
    ...agentsRoutes(watcher),
    ...sessionRoutes(watcher),
    ...uiRoutes(uiDir),
  };
}

export { agentsRoutes } from "./agents";
export { sessionRoutes } from "./session";
export { uiRoutes } from "./ui";
