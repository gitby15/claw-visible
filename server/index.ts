import path from "path";
import { startAgentWatcher } from "./agent";
import type { ServerWebSocket } from "bun";

const PORT = 3009;
const UI_DIR = path.join(__dirname, "../ui");

// 所有连接的 WebSocket 客户端
const clients = new Set<ServerWebSocket<unknown>>();

export function startServer() {
  // 启动 AgentWatcher，新 entry 通过 WebSocket 广播给前端
  const watcher = startAgentWatcher((agentName, sessionName, sessionKey, entries, sessionState, agentState) => {
    const message = JSON.stringify({ agentName, sessionName, sessionKey, entries, sessionState, agentState });
    for (const ws of clients) {
      ws.send(message);
    }
  });

  Bun.serve({
    port: PORT,
    routes: {
      "/api/agents": () => {
        return Response.json(watcher.getSnapshot());
      },
    },
    async fetch(req, server) {
      const url = new URL(req.url);

      // Session detail API
      if (url.pathname === "/api/session") {
        const key = url.searchParams.get("key");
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
      }

      // WebSocket 升级
      if (url.pathname === "/ws") {
        if (server.upgrade(req)) return;
        return new Response("WebSocket upgrade failed", { status: 500 });
      }

      // /ui 静态文件
      if (url.pathname === "/ui") {
        return Response.redirect(url.origin + "/ui/", 301);
      }
      if (url.pathname.startsWith("/ui/")) {
        const filePath = path.join(UI_DIR, url.pathname.replace("/ui", "") || "/index.html");

        if (!filePath.startsWith(UI_DIR)) {
          return new Response("Forbidden", { status: 403 });
        }

        const serveFile = async (fp: string) => {
          const f = Bun.file(fp);
          if (!(await f.exists())) return null;
          const ext = fp.split(".").pop()?.toLowerCase() ?? "";
          const mime: Record<string, string> = {
            html: "text/html; charset=utf-8",
            js: "text/javascript; charset=utf-8",
            css: "text/css; charset=utf-8",
            json: "application/json",
            png: "image/png",
            jpg: "image/jpeg",
            svg: "image/svg+xml",
          };
          return new Response(f, {
            headers: { "Content-Type": mime[ext] || "application/octet-stream" },
          });
        };

        const resp = await serveFile(filePath);
        if (resp) return resp;

        const resp2 = await serveFile(path.join(filePath, "index.html"));
        if (resp2) return resp2;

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

  return watcher;
}
