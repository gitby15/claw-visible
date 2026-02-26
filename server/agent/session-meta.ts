import fs from "fs";
import type { SessionOrigin, SessionMeta } from "./types";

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
      inputTokens: v.inputTokens ?? 0,
      outputTokens: v.outputTokens ?? 0,
      totalTokens: v.totalTokens ?? 0,
      contextTokens: v.contextTokens ?? 0,
    };
  });
}
