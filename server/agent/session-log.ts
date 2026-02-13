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

// ---- ContentBlock discriminated union ----

export interface TextBlock {
  type: "text";
  text: string;
}

export interface ThinkingBlock {
  type: "thinking";
  thinking: string;
  thinkingSignature?: string;
}

export interface ToolCallBlock {
  type: "toolCall";
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ImageBlock {
  type: "image";
  data: string;
  mimeType: string;
}

export type ContentBlock =
  | TextBlock
  | ThinkingBlock
  | ToolCallBlock
  | ImageBlock;

// ---- Message ----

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
    role: "user" | "assistant" | "toolResult";
    content: ContentBlock[];
    api?: string;
    provider?: string;
    model?: string;
    usage?: MessageUsage;
    stopReason?: "stop" | "toolUse" | (string & {});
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

// ---- Log tree ----

export interface LogNode {
  entry: SessionLogEntry;
  children: LogNode[];
}

/** 将扁平的 entry 数组构建为树形结构，返回根节点数组 */
export function buildLogTree(entries: SessionLogEntry[]): LogNode[] {
  const nodeMap = new Map<string, LogNode>();
  const roots: LogNode[] = [];

  // 先为每个 entry 创建节点
  for (const entry of entries) {
    nodeMap.set(entry.id, { entry, children: [] });
  }

  // 根据 parentId 建立父子关系
  for (const entry of entries) {
    const node = nodeMap.get(entry.id)!;
    if (entry.parentId === null) {
      roots.push(node);
    } else {
      const parent = nodeMap.get(entry.parentId);
      if (parent) {
        parent.children.push(node);
      } else {
        // parentId 指向不在当前数组中的节点，作为根处理
        roots.push(node);
      }
    }
  }

  return roots;
}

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
    try {
      const buf = Buffer.alloc(size - offset);
      fs.readSync(fd, buf, 0, buf.length, offset);
      offset = size;

      const entries: SessionLogEntry[] = [];
      for (const line of buf.toString("utf-8").split("\n")) {
        if (!line.trim()) continue;
        try {
          entries.push(JSON.parse(line));
        } catch {}
      }

      if (entries.length > 0) handler(entries);
    } finally {
      fs.closeSync(fd);
    }
  }

  const dir = path.dirname(filePath);
  const fileName = path.basename(filePath);

  if (!fs.existsSync(dir)) {
    console.warn(`[watchSessionLog] Directory not found: ${dir}`);
    return () => {};
  }

  const watcher = fs.watch(dir, (_event, file) => {
    if (file === fileName) readNewEntries();
  });

  return () => watcher.close();
}
