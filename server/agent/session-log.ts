import fs from "fs";
import path from "path";

// ===================== 类型 =====================

interface BaseLogEntry {
  id: string;
  parentId: string | null;
  timestamp: string;
}

export interface SessionEntry extends BaseLogEntry {
  type: "session";
  version: number;
  cwd: string;
}

export interface ContentBlock {
  type: "text" | "thinking" | string;
  text?: string;
  thinking?: string;
  [key: string]: unknown;
}

export interface MessageUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  cost: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    total: number;
  };
}

export interface MessageEntry extends BaseLogEntry {
  type: "message";
  message: {
    role: "user" | "assistant";
    content: ContentBlock[];
    api?: string;
    provider?: string;
    model?: string;
    usage?: MessageUsage;
    stopReason?: string;
    timestamp: number;
  };
}

export interface ThinkingLevelChangeEntry extends BaseLogEntry {
  type: "thinking_level_change";
  thinkingLevel: "off" | "low" | "medium" | "high";
}

export interface ModelChangeEntry extends BaseLogEntry {
  type: "model_change";
  provider: string;
  modelId: string;
}

export interface CustomEntry extends BaseLogEntry {
  type: "custom";
  customType: string;
  data: Record<string, unknown>;
}

export type SessionLogEntry =
  | SessionEntry
  | MessageEntry
  | ThinkingLevelChangeEntry
  | ModelChangeEntry
  | CustomEntry;

// ===================== 方法 =====================

/** 监听 jsonl 文件的增量变化，回调传递新增的 SessionLogEntry 数组 */
export function watchSessionLog(
  filePath: string,
  handler: (entries: SessionLogEntry[]) => void,
): () => void {
  let offset = fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;

  function readNewEntries() {
    if (!fs.existsSync(filePath)) return;
    const size = fs.statSync(filePath).size;

    if (size < offset) offset = 0;
    if (size === offset) return;

    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(size - offset);
    fs.readSync(fd, buf, 0, buf.length, offset);
    fs.closeSync(fd);
    offset = size;

    const entries: SessionLogEntry[] = [];
    for (const line of buf.toString("utf-8").split("\n")) {
      if (!line.trim()) continue;
      try {
        entries.push(JSON.parse(line));
      } catch {}
    }

    if (entries.length > 0) handler(entries);
  }

  const dir = path.dirname(filePath);
  const fileName = path.basename(filePath);

  const watcher = fs.watch(dir, (_event, file) => {
    if (file === fileName) readNewEntries();
  });

  return () => watcher.close();
}
