import fs from "fs";
import path from "path";

// 给定一个jsonl文件，监听文件变化，然后给handler传递一个json数组（这个jsonl增加了什么内容）
function listenSessionJsonlFile(
  filePath: string,
  handler: (newItems: unknown[]) => void,
): () => void {
  // 记录已读取的字节偏移量，用于增量读取
  let offset = 0;

  // 初始化偏移量：如果文件已存在，跳过已有内容
  if (fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    offset = stat.size;
  }

  /**
   * 读取文件中新增的内容，解析为 JSON 数组并传给 handler
   */
  function readNewLines() {
    if (!fs.existsSync(filePath)) return;

    const stat = fs.statSync(filePath);

    // 文件被截断或重建，重置偏移量
    if (stat.size < offset) {
      offset = 0;
    }

    // 没有新内容
    if (stat.size === offset) return;

    // 读取新增部分
    const fd = fs.openSync(filePath, "r");
    const buffer = Buffer.alloc(stat.size - offset);
    fs.readSync(fd, buffer, 0, buffer.length, offset);
    fs.closeSync(fd);

    offset = stat.size;

    const newContent = buffer.toString("utf-8");
    const lines = newContent.split("\n").filter((line) => line.trim() !== "");

    const newItems: unknown[] = [];
    for (const line of lines) {
      try {
        newItems.push(JSON.parse(line));
      } catch {
        console.warn(`[listenSessionJsonlFile] Failed to parse line: ${line}`);
      }
    }

    if (newItems.length > 0) {
      handler(newItems);
    }
  }

  // 监听文件所在目录
  const watchDir = path.dirname(filePath);
  const fileName = path.basename(filePath);

  const watcher = fs.watch(watchDir, (eventType, changedFile) => {
    if (changedFile !== fileName) return;
    readNewLines();
  });

  console.log(`[listenSessionJsonlFile] Watching: ${filePath}`);

  // 返回清理函数
  return () => {
    watcher.close();
    console.log(`[listenSessionJsonlFile] Stopped watching: ${filePath}`);
  };
}

/**
 * 解析sessions.json文件，这是一个meta文件
 * 第一层：记录都有哪些会话，每个会话是一个对象。
 * 第一层的结构： agent:[agent-name]:[session-name]: {...}
 * 第二层: 每个会话的meta信息
 * - sessionFile: 对应的会话日志文件名，跟sessionId相呼应
 * - updatedAt: 会话的更新时间
 * - origin: 一个对象，User的信息，origin.label的user的昵称
 * - skills: 有哪些skill
 * - tools: 有哪些tools
 * 你可以去~/.openclaw/agents/main文件夹看一下真实的数据
 **/

interface SessionOrigin {
  label: string;
  provider: string;
  surface: string;
  chatType: string;
  from: string;
  to: string;
  accountId: string;
}

interface SessionSkill {
  name: string;
  description?: string;
  filePath?: string;
}

interface SessionTool {
  name: string;
  summaryChars?: number;
  schemaChars?: number;
}

interface SessionMeta {
  /** session key，格式 agent:[agent-name]:[session-name] */
  key: string;
  /** agent 名称 */
  agentName: string;
  /** session 名称 */
  sessionName: string;
  /** session ID */
  sessionId: string;
  /** 对应的会话日志文件路径 */
  sessionFile: string;
  /** 会话更新时间戳 */
  updatedAt: number;
  /** 用户信息 */
  origin: SessionOrigin;
  /** 技能列表 */
  skills: SessionSkill[];
  /** 工具列表 */
  tools: SessionTool[];
  /** 使用的模型 */
  model: string;
  /** 模型提供方 */
  modelProvider: string;
}

function parseSessionMetaFile(filePath: string): SessionMeta[] {
  if (!fs.existsSync(filePath)) {
    console.warn(`[parseSessionMetaFile] File not found: ${filePath}`);
    return [];
  }

  const content = fs.readFileSync(filePath, "utf-8");

  let raw: Record<string, any>;
  try {
    raw = JSON.parse(content);
  } catch {
    console.warn(`[parseSessionMetaFile] Failed to parse JSON: ${filePath}`);
    return [];
  }

  const sessions: SessionMeta[] = [];

  for (const [key, value] of Object.entries(raw)) {
    // 解析 key: agent:[agent-name]:[session-name]
    const parts = key.split(":");
    const agentName = parts[1] ?? "";
    const sessionName = parts[2] ?? "";

    // 提取 skills
    const skills: SessionSkill[] = (
      value.skillsSnapshot?.resolvedSkills ?? []
    ).map((s: any) => ({
      name: s.name,
      description: s.description,
      filePath: s.filePath,
    }));

    // 提取 tools
    const tools: SessionTool[] = (
      value.systemPromptReport?.tools?.entries ?? []
    ).map((t: any) => ({
      name: t.name,
      summaryChars: t.summaryChars,
      schemaChars: t.schemaChars,
    }));

    sessions.push({
      key,
      agentName,
      sessionName,
      sessionId: value.sessionId ?? "",
      sessionFile: value.sessionFile ?? "",
      updatedAt: value.updatedAt ?? 0,
      origin: value.origin ?? { label: "", provider: "", surface: "", chatType: "", from: "", to: "", accountId: "" },
      skills,
      tools,
      model: value.model ?? "",
      modelProvider: value.modelProvider ?? "",
    });
  }

  return sessions;
}

export { listenSessionJsonlFile, parseSessionMetaFile };
export type { SessionMeta, SessionOrigin, SessionSkill, SessionTool };
