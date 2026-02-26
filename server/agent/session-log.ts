import fs from "fs";
import path from "path";
import type { SessionLogEntry, LogNode } from "./types";

const TAIL_BUF_SIZE = 512 * 1024; // 读取文件末尾 512KB 用于解析最后 N 行

/** 从 jsonl 文件末尾读取最后 n 行并解析为 SessionLogEntry[]，用于初始化 session 页面 */
export function readLastLines(filePath: string, n: number): SessionLogEntry[] {
  if (!fs.existsSync(filePath)) return [];

  const stat = fs.statSync(filePath);
  const size = stat.size;
  if (size === 0) return [];

  const fd = fs.openSync(filePath, "r");
  try {
    const readSize = Math.min(size, TAIL_BUF_SIZE);
    const buf = Buffer.alloc(readSize);
    fs.readSync(fd, buf, 0, readSize, size - readSize);
    const text = buf.toString("utf-8");
    const lines = text.split("\n").filter((l) => l.trim());
    // 若从文件中间开始读，第一段可能是不完整行，去掉
    if (lines.length > n) lines.shift();
    const lastLines = lines.slice(-n);
    const entries: SessionLogEntry[] = [];
    for (const line of lastLines) {
      try {
        entries.push(JSON.parse(line));
      } catch {
        // 忽略解析失败的行
      }
    }
    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

/** 将扁平的 entry 数组构建为树形结构，返回根节点数组 */
export function buildLogTree(entries: SessionLogEntry[]): LogNode[] {
  const nodeMap = new Map<string, LogNode>();
  const roots: LogNode[] = [];

  for (const entry of entries) {
    nodeMap.set(entry.id, { entry, children: [] });
  }

  for (const entry of entries) {
    const node = nodeMap.get(entry.id)!;
    if (entry.parentId === null) {
      roots.push(node);
    } else {
      const parent = nodeMap.get(entry.parentId);
      if (parent) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }
  }

  return roots;
}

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
