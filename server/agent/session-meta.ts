import fs from "fs";

// ===================== 类型 =====================

export interface SessionOrigin {
  label: string;
  provider: string;
  surface: string;
  chatType: string;
  from: string;
  to: string;
  accountId: string;
}

export interface SessionMeta {
  /** session key，格式 agent:[agent-name]:[session-name] */
  key: string;
  agentName: string;
  sessionName: string;
  sessionId: string;
  /** 对应的 jsonl 会话日志文件路径 */
  sessionFile: string;
  updatedAt: number;
  origin: SessionOrigin;
  skills: { name: string; description?: string }[];
  tools: { name: string }[];
  model: string;
  modelProvider: string;
}

// ===================== 方法 =====================

const EMPTY_ORIGIN: SessionOrigin = {
  label: "", provider: "", surface: "", chatType: "", from: "", to: "", accountId: "",
};

/** 解析 sessions.json，返回所有会话的 meta 信息 */
export function parseSessionsMeta(filePath: string): SessionMeta[] {
  if (!fs.existsSync(filePath)) return [];

  let raw: Record<string, any>;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch {
    return [];
  }

  return Object.entries(raw).map(([key, v]) => {
    const [, agentName = "", sessionName = ""] = key.split(":");
    return {
      key,
      agentName,
      sessionName,
      sessionId: v.sessionId ?? "",
      sessionFile: v.sessionFile ?? "",
      updatedAt: v.updatedAt ?? 0,
      origin: v.origin ?? EMPTY_ORIGIN,
      skills: (v.skillsSnapshot?.resolvedSkills ?? []).map((s: any) => ({
        name: s.name,
        description: s.description,
      })),
      tools: (v.systemPromptReport?.tools?.entries ?? []).map((t: any) => ({
        name: t.name,
      })),
      model: v.model ?? "",
      modelProvider: v.modelProvider ?? "",
    };
  });
}
