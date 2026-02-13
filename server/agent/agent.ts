import fs from "fs";
import path from "path";

// ===================== 类型 =====================

export interface Agent {
  /** agent 名称（目录名） */
  name: string;
  /** agent 目录绝对路径 */
  path: string;
}

// ===================== 方法 =====================

const AGENTS_DIR = path.join(
  process.env.HOME || process.env.USERPROFILE || "",
  ".openclaw",
  "agents",
);

/** 扫描 ~/.openclaw/agents 下的所有 agent 目录 */
export function scanAgents(): Agent[] {
  if (!fs.existsSync(AGENTS_DIR)) return [];

  return fs
    .readdirSync(AGENTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => ({ name: d.name, path: path.join(AGENTS_DIR, d.name) }));
}

/** 监听 agent 的 sessions.json 变化 */
export function watchSessionsMeta(agent: Agent, onChange: () => void): () => void {
  const dir = path.join(agent.path, "sessions");

  if (!fs.existsSync(dir)) return () => {};

  const watcher = fs.watch(dir, (_event, file) => {
    if (file === "sessions.json") onChange();
  });

  return () => watcher.close();
}
