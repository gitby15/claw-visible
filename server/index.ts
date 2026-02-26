import path from "path";
import { startAgentWatcher } from "./agent";
import { createRoutes } from "./routes";
import type { ServerWebSocket } from "bun";

const PORT = 3009;
const UI_DIR = path.join(__dirname, "../ui");

const clients = new Set<ServerWebSocket<unknown>>();

export function startServer() {
  const watcher = startAgentWatcher((agentName, sessionName, sessionKey, entries, sessionState, agentState) => {
    const message = JSON.stringify({ agentName, sessionName, sessionKey, entries, sessionState, agentState });
    for (const ws of clients) {
      ws.send(message);
    }
  });

  Bun.serve({
    port: PORT,
    routes: createRoutes(watcher, UI_DIR),
    fetch(req, server) {
      const url = new URL(req.url);
      if (url.pathname === "/ws") {
        if (server.upgrade(req)) return undefined;
        return new Response("WebSocket upgrade failed", { status: 500 });
      }
      return new Response("Not found", { status: 404 });
    },
    websocket: {
      open(ws) {
        clients.add(ws);
        console.log(`[WS] Client connected (${clients.size} total)`);
      },
      message(_ws, _message) {
        // 前端暂时不需要发消息给服务端
      },
      close(ws) {
        clients.delete(ws);
        console.log(`[WS] Client disconnected (${clients.size} total)`);
      },
    },
    development: {
      hmr: true,
      console: true,
    },
  });

  console.log(`Server running at http://localhost:${PORT}/`);
  console.log(`UI: http://localhost:${PORT}/ui`);
  console.log(`WS: ws://localhost:${PORT}/ws`);

  return watcher;
}
