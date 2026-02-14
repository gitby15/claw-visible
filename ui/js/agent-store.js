// ---- Agent 数据仓库（模型层，无 DOM） ----

/**
 * AgentStore 管理 agents 快照的获取、缓存和 WS 增量更新。
 * 通过回调通知外部（视图层）数据变更。
 */
export class AgentStore {
  /** @type {Array} 缓存的 agents 快照 */
  agents = [];

  /** @type {((agents: Array) => void) | null} agents 列表变更回调 */
  onAgentsChange = null;

  /**
   * @type {((data: {agentName:string, sessionName:string, sessionKey:string,
   *   entries:Array, sessionState:string, agentState:string}) => void) | null}
   * 单条 WS 消息回调（用于 session 页面监听特定 session 的更新）
   */
  onWsMessage = null;

  /** 从 /api/agents 拉取完整快照 */
  async fetchAgents() {
    const res = await fetch("/api/agents");
    this.agents = await res.json();
    this.onAgentsChange?.(this.agents);
    return this.agents;
  }

  /** 根据 sessionKey 查找 session（从缓存） */
  findSession(sessionKey) {
    for (const agent of this.agents) {
      const session = agent.sessions.find((s) => s.sessionKey === sessionKey);
      if (session) return { agent, session };
    }
    return null;
  }

  /**
   * 处理一条 WS 推送消息。
   * 更新缓存中对应 session 的状态，若是新 session 则触发重新拉取。
   */
  handleWsMessage(data) {
    const { sessionKey, agentName, sessionName, sessionState, agentState } = data;
    const key = sessionKey || `agent:${agentName}:${sessionName}`;

    // 尝试更新缓存
    let found = false;
    for (const agent of this.agents) {
      const session = agent.sessions.find((s) => s.sessionKey === key);
      if (session) {
        const sessionChanged = session.state !== sessionState;
        const agentChanged = agentState && agent.state !== agentState;
        session.state = sessionState;
        if (agentState) agent.state = agentState;
        if (sessionChanged || agentChanged) this.onAgentsChange?.(this.agents);
        found = true;
        break;
      }
    }

    // 新 session，重新拉取
    if (!found) {
      this.fetchAgents().catch(() => {});
    }

    // 透传给外部（session 页面用）
    this.onWsMessage?.(data);
  }
}
