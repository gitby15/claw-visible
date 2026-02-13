import path from "path";
import { startAgentWatcher } from "./agent";
import type { ServerWebSocket } from "bun";

const PORT = 3009;
const UI_DIR = path.join(__dirname, "../ui");

// 所有连接的 WebSocket 客户端
const clients = new Set<ServerWebSocket<unknown>>();

export function startServer() {
  // 启动 AgentWatcher，新 entry 通过 WebSocket 广播给前端
  const stopWatcher = startAgentWatcher((agentName, sessionName, entries) => {
    const message = JSON.stringify({ agentName, sessionName, entries });
    for (const ws of clients) {
      ws.send(message);
    }
  });

  Bun.serve({
    port: PORT,
    routes: {
      "/api/*": (req) => {
        return Response.json({
          path: new URL(req.url).pathname,
          timestamp: new Date().toISOString(),
        });
      },
    },
    async fetch(req, server) {
      const url = new URL(req.url);

      // WebSocket 升级
      if (url.pathname === "/ws") {
        if (server.upgrade(req)) return;
        return new Response("WebSocket upgrade failed", { status: 500 });
      }

      // /ui 静态文件
      if (url.pathname.startsWith("/ui")) {
        const filePath = path.join(UI_DIR, url.pathname.replace("/ui", "") || "/index.html");

        if (!filePath.startsWith(UI_DIR)) {
          return new Response("Forbidden", { status: 403 });
        }

        const file = Bun.file(filePath);
        if (await file.exists()) return new Response(file);

        const indexFile = Bun.file(path.join(filePath, "index.html"));
        if (await indexFile.exists()) return new Response(indexFile);

        return new Response("Not found", { status: 404 });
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

  return stopWatcher;
}
