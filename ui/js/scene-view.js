// ---- 主场景视图（Agent 级别渲染，hover 展示 sessions） ----

import { escapeHtml } from "./utils.js";

const STATE_LABELS = {
  idle: "idle",
  finished: "done",
  thinking: "thinking",
  toolCalling: "tool call",
  waitingToolResult: "waiting",
  error: "error",
};

function sessionStateLabel(state) {
  return STATE_LABELS[state] || state;
}

/** 渲染单个 session popover 条目 */
function renderPopoverItem(session) {
  const shortName =
    session.sessionName.length > 24
      ? session.sessionName.slice(0, 22) + "..."
      : session.sessionName;
  return `<a class="popover-item" href="/ui/session.html?key=${encodeURIComponent(session.sessionKey)}" target="_blank">
    <span class="popover-dot st-${session.state}"></span>
    <span class="popover-name" title="${escapeHtml(session.sessionName)}">${escapeHtml(shortName)}</span>
    <span class="popover-state">${sessionStateLabel(session.state)}</span>
  </a>`;
}

/** 渲染单个 Agent 卡片 */
function renderAgentCard(agent) {
  const isBusy = agent.state === "busy";
  const cardClass = isBusy ? "busy" : "waiting";

  // Sleeping Zzz particles (waiting) or sparkle particles (busy)
  const particles = isBusy
    ? `<span class="sparkle">✦</span><span class="sparkle">✦</span><span class="sparkle">✦</span>`
    : `<span class="zzz">💤</span><span class="zzz">💤</span><span class="zzz">💤</span>`;

  const stateText = isBusy ? "busy" : "waiting";

  // Sessions sorted: active first, then by name
  const sessions = [...agent.sessions].sort((a, b) => {
    const aw = a.state === "idle" ? 1 : 0;
    const bw = b.state === "idle" ? 1 : 0;
    return aw - bw || a.sessionName.localeCompare(b.sessionName);
  });

  const sessionCount = sessions.length;

  return `<div class="agent-card ${cardClass}" data-agent="${escapeHtml(agent.name)}">
    <div class="agent-emoji">
      ${agent.emoji}
      ${particles}
    </div>
    <div class="agent-name" title="${escapeHtml(agent.name)}">${escapeHtml(agent.name)}</div>
    <div class="agent-state s-${agent.state}">${stateText}</div>
    <div class="session-count">${sessionCount} session${sessionCount !== 1 ? "s" : ""}</div>
    <div class="session-popover">
      <div class="session-popover-inner">
        <div class="popover-title">Sessions</div>
        <div class="popover-list">
          ${sessions.map(renderPopoverItem).join("")}
        </div>
      </div>
    </div>
  </div>`;
}

/**
 * 渲染整个场景
 * @param {HTMLElement} sceneEl  场景容器
 * @param {Array}       agents   agents 快照
 */
export function renderScene(sceneEl, agents) {
  if (!agents.length) {
    sceneEl.innerHTML =
      '<div class="scene-empty"><div class="empty-emoji">🌙</div>No agents found</div>';
    return;
  }

  // Sort: busy agents first, then by name
  const sorted = [...agents].sort((a, b) => {
    const aw = a.state === "busy" ? 0 : 1;
    const bw = b.state === "busy" ? 0 : 1;
    return aw - bw || a.name.localeCompare(b.name);
  });

  sceneEl.innerHTML = sorted.map(renderAgentCard).join("");
}
