import type {
  SessionLogEntry,
  SessionState,
  AgentOverallState,
  TimerTransitionHandler,
} from "./types";

/** finished -> idle 定时器延迟（毫秒） */
const FINISHED_TIMEOUT_MS = 5_000;

// ===================== 推导 =====================

/** 根据最新 entry 和前一个状态，推导出新的 SessionState */
export function deriveSessionState(
  entry: SessionLogEntry,
  previous: SessionState,
): SessionState {
  if (entry.type !== "message") {
    return entry.type === "session" ? "idle" : previous;
  }

  const { role, stopReason } = entry.message;

  switch (role) {
    case "user":
      return "thinking";
    case "assistant":
      if (stopReason === "toolUse") return "toolCalling";
      if (stopReason === "stop") return "finished";
      return "thinking";
    case "toolResult":
      return "thinking";
    default:
      return previous;
  }
}

/** 从一组 session 状态聚合出 agent 整体状态 */
export function deriveOverallState(sessionStates: SessionState[]): AgentOverallState {
  return sessionStates.some((s) => s !== "idle" && s !== "finished") ? "busy" : "waiting";
}

// ===================== Tracker =====================

export class AgentStateTracker {
  private sessionStates = new Map<string, SessionState>();
  private agentToSessions = new Map<string, Set<string>>();
  private sessionToAgent = new Map<string, string>();
  private finishedTimers = new Map<string, Timer>();
  private onTimerTransition?: TimerTransitionHandler;

  constructor(onTimerTransition?: TimerTransitionHandler) {
    this.onTimerTransition = onTimerTransition;
  }

  /** 注册 agent -> session 映射 */
  register(agentName: string, sessionKey: string) {
    if (!this.agentToSessions.has(agentName)) {
      this.agentToSessions.set(agentName, new Set());
    }
    this.agentToSessions.get(agentName)!.add(sessionKey);
    this.sessionToAgent.set(sessionKey, agentName);
  }

  /** 获取某个 session 当前状态 */
  getSessionState(sessionKey: string): SessionState {
    return this.sessionStates.get(sessionKey) ?? "idle";
  }

  /** 获取某个 agent 的整体状态 */
  getOverallState(agentName: string): AgentOverallState {
    const keys = this.agentToSessions.get(agentName);
    if (!keys || keys.size === 0) return "waiting";

    const states = Array.from(keys).map((k) => this.getSessionState(k));
    return deriveOverallState(states);
  }

  /** 获取某个 agent 下所有 session key */
  getSessionKeys(agentName: string): string[] {
    return Array.from(this.agentToSessions.get(agentName) ?? []);
  }

  /**
   * 处理一批 entries，逐条推导 session 状态。
   * 返回最终 session 状态；如果没变返回 null。
   */
  process(sessionKey: string, entries: SessionLogEntry[]): SessionState | null {
    this.cancelTimer(sessionKey);

    const before = this.getSessionState(sessionKey);
    let state = before;

    for (const entry of entries) {
      state = deriveSessionState(entry, state);
    }

    this.sessionStates.set(sessionKey, state);

    if (state === "finished") {
      this.scheduleIdleTransition(sessionKey);
    }

    return state !== before ? state : null;
  }

  clear() {
    for (const t of this.finishedTimers.values()) clearTimeout(t);
    this.finishedTimers.clear();
    this.sessionStates.clear();
    this.agentToSessions.clear();
    this.sessionToAgent.clear();
  }

  // ---------- 内部方法 ----------

  private cancelTimer(sessionKey: string) {
    const existing = this.finishedTimers.get(sessionKey);
    if (existing) {
      clearTimeout(existing);
      this.finishedTimers.delete(sessionKey);
    }
  }

  private scheduleIdleTransition(sessionKey: string) {
    const timer = setTimeout(() => {
      this.finishedTimers.delete(sessionKey);

      if (this.getSessionState(sessionKey) !== "finished") return;

      this.sessionStates.set(sessionKey, "idle");

      const agentName = this.sessionToAgent.get(sessionKey);
      if (agentName && this.onTimerTransition) {
        this.onTimerTransition(
          sessionKey,
          "idle",
          agentName,
          this.getOverallState(agentName),
        );
      }
    }, FINISHED_TIMEOUT_MS);

    this.finishedTimers.set(sessionKey, timer);
  }
}
