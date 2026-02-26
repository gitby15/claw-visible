import path from "path";

const MIME: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  svg: "image/svg+xml",
};

async function serveFile(uiDir: string, filePath: string): Promise<Response | null> {
  const resolved = path.resolve(uiDir, filePath);
  if (!resolved.startsWith(path.resolve(uiDir))) return null;
  const f = Bun.file(resolved);
  if (!(await f.exists())) return null;
  const ext = resolved.split(".").pop()?.toLowerCase() ?? "";
  return new Response(f, {
    headers: { "Content-Type": MIME[ext] || "application/octet-stream" },
  });
}

export function uiRoutes(uiDir: string) {
  return {
    "/ui": {
      GET: (req: Request) =>
        Response.redirect(new URL(req.url).origin + "/ui/", 301),
    },
    "/ui/*": {
      GET: async (req: Request) => {
        const pathname = new URL(req.url).pathname;
        const subPath = pathname.replace(/^\/ui\/?/, "") || "index.html";

        const resp = await serveFile(uiDir, subPath);
        if (resp) return resp;
        const respIndex = await serveFile(uiDir, path.join(subPath, "index.html"));
        if (respIndex) return respIndex;
        return new Response("Not found", { status: 404 });
      },
    },
  };
}
