// ---- Session 详情页视图（纯 UI 渲染，不含数据获取 / WS） ----

import { escapeHtml, formatTokens, stateBadge, timeAgo, getEntryTimestamp } from "./utils.js";

// ---- 消息文本处理 ----

/**
 * 检测并分离 user 消息中的系统元数据（如 "Conversation info (untrusted metadata): ..."）
 * @returns {{ systemPart: string|null, userPart: string }}
 */
function splitUserText(text) {
  // 常见模式：开头有 "Conversation info..." 或 "<context>..." 等系统前缀
  const sysPatterns = [
    /^(Conversation info\s*\(untrusted metadata\):[\s\S]*?```\s*\n?)/i,
    /^(<context>[\s\S]*?<\/context>\s*\n?)/i,
    /^(System:\s*[\s\S]*?\n\n)/i,
  ];
  for (const pat of sysPatterns) {
    const m = text.match(pat);
    if (m) {
      return { systemPart: m[1].trim(), userPart: text.slice(m[1].length).trim() };
    }
  }
  return { systemPart: null, userPart: text };
}

// ---- 列渲染器 ----

/** 渲染 Messages 列的一个条目 */
function renderMessageEntry(entry, index) {
  const { role, content } = entry.message;
  const isUser = role === "user";
  const cls = isUser ? "user" : "assistant";
  const icon = isUser ? "U" : "A";
  const name = isUser ? "User" : "Assistant";

  let bodyHtml = "";
  for (const block of content || []) {
    if (block.type === "text") {
      if (isUser) {
        const { systemPart, userPart } = splitUserText(block.text);
        if (systemPart) {
          bodyHtml += `<div class="sys-info"><span class="sys-arrow">&#9656;</span> system metadata</div>`;
          bodyHtml += `<div class="sys-info-body">${escapeHtml(systemPart)}</div>`;
        }
        if (userPart) {
          bodyHtml += `<div class="text-block">${escapeHtml(userPart)}</div>`;
        }
      } else {
        bodyHtml += `<div class="text-block">${escapeHtml(block.text)}</div>`;
      }
    } else if (block.type === "image") {
      bodyHtml += `<div class="text-block" style="opacity:0.5">[image: ${escapeHtml(block.mimeType)}]</div>`;
    }
  }

  if (!bodyHtml) bodyHtml = '<span style="opacity:0.2">( empty )</span>';

  const ts = getEntryTimestamp(entry);
  const time = ts ? timeAgo(ts) : "";

  return `<div class="msg-bubble ${cls}">
    <div class="bubble-header">
      <span class="role-icon">${icon}</span>
      <span class="role-name">${name}</span>
      <span class="entry-time" data-ts="${ts}">${time}</span>
      <span class="msg-idx">#${index + 1}</span>
    </div>
    <div class="msg-body">${bodyHtml}</div>
  </div>`;
}

/** 渲染 Thinking 列的一个条目 */
function renderThinkingEntry(entry, index) {
  const blocks = (entry.message.content || [])
    .filter((b) => b.type === "thinking")
    .map((b) => `<div class="think-text">${escapeHtml(b.thinking)}</div>`)
    .join("");

  const ts = getEntryTimestamp(entry);
  const time = ts ? timeAgo(ts) : "";

  return `<div class="think-entry">
    <div class="think-header">
      <span class="think-icon">&#128161;</span>
      <span class="entry-time" data-ts="${ts}">${time}</span>
      <span class="think-idx">#${index + 1}</span>
    </div>
    ${blocks}
  </div>`;
}

// ---- Tool Use: 按 _groupId 将 toolCall + toolResult 合并渲染 ----

/**
 * 将 toolUse 列表按 _groupId 聚合。
 * 同一个 assistant 消息可能包含多个 toolCall block，
 * 而对应的 toolResult（通过 parentId）会归到同一个 group。
 * @returns {Array<{ gid: string, calls: Array<{block, entry}>, results: Array<{text, entry}>, ts: number }>}
 */
function groupToolEntries(entries) {
  const map = new Map();
  for (const entry of entries) {
    const gid = entry._groupId || "";
    if (!map.has(gid)) map.set(gid, { gid, calls: [], results: [], ts: 0 });
    const group = map.get(gid);
    const ts = getEntryTimestamp(entry);
    if (ts > group.ts) group.ts = ts;

    if (entry.message.role === "toolResult") {
      const text = (entry.message.content || [])
        .map((b) => (b.type === "text" ? b.text : ""))
        .join("");
      group.results.push({ text, entry });
    } else {
      // assistant toolCall blocks
      for (const block of (entry.message.content || []).filter((b) => b.type === "toolCall")) {
        group.calls.push({ block, entry });
      }
    }
  }
  return [...map.values()];
}

/** 渲染单个 call + result 对 */
function renderCallPair(call, result, ts) {
  let html = "";

  if (call) {
    const callTs = getEntryTimestamp(call.entry);
    const callTime = callTs ? timeAgo(callTs) : "";
    html += `<div class="tool-call-section">
      <div class="tool-header">
        <span class="tool-icon">&#9654;</span>
        <span class="tool-name">${escapeHtml(call.block.name)}</span>
        <span class="entry-time" data-ts="${callTs}">${callTime}</span>
      </div>
      <div class="tool-args">
        <div class="tool-label">arguments</div>
        <div class="tool-code">${escapeHtml(JSON.stringify(call.block.arguments, null, 2))}</div>
      </div>
    </div>`;
  }

  if (result) {
    const resTs = getEntryTimestamp(result.entry);
    const resTime = resTs ? timeAgo(resTs) : "";
    html += `<div class="tool-result-section">
      <div class="tool-result-header">
        <span class="tool-icon">&#9664;</span>
        <span class="tool-result-label">result</span>
        <span class="entry-time" data-ts="${resTs}">${resTime}</span>
      </div>
      <div class="tool-result">
        <div class="tool-code">${escapeHtml(result.text || "(empty)")}</div>
      </div>
    </div>`;
  }

  return html;
}

/** 渲染一个 tool 组（可能包含多个 call+result 对） */
function renderToolGroup(group) {
  const { gid, calls, results } = group;

  const pairs = [];
  const unmatchedResults = [...results];

  for (const call of calls) {
    const result = unmatchedResults.length > 0 ? unmatchedResults.shift() : null;
    pairs.push({ call, result });
  }
  // 剩余的没有匹配 call 的 result
  for (const result of unmatchedResults) {
    pairs.push({ call: null, result });
  }

  const pairsHtml = pairs.map((p) => renderCallPair(p.call, p.result, group.ts)).join("");

  return `<div class="tool-entry tool-group">
    ${pairsHtml}
  </div>`;
}

/** 专门渲染 Tool Use 列：先分组再渲染 */
function renderToolColumn(el, entries, headerEl) {
  if (!el) return;
  const groups = groupToolEntries(entries);
  if (headerEl) {
    const countEl = headerEl.querySelector(".col-count");
    if (countEl)
      countEl.textContent = groups.length ? `(${groups.length})` : "";
  }
  if (groups.length === 0) {
    el.innerHTML = '<div class="log-empty">No entries yet</div>';
    return;
  }
  // 新的在上面
  el.innerHTML = groups
    .map((g) => renderToolGroup(g))
    .reverse()
    .join("");
}

// ---- 列渲染 ----

function renderColumn(el, entries, headerEl, renderFn) {
  if (!el) return;
  if (headerEl) {
    const countEl = headerEl.querySelector(".col-count");
    if (countEl)
      countEl.textContent = entries.length ? `(${entries.length})` : "";
  }
  if (entries.length === 0) {
    el.innerHTML = '<div class="log-empty">No entries yet</div>';
    return;
  }
  // 新的在上面：倒序渲染，index 保持原始顺序
  const total = entries.length;
  el.innerHTML = entries
    .map((e, i) => renderFn(e, i))
    .reverse()
    .join("");
}

/**
 * 渲染三列日志
 */
export function renderAllLogs(els, logs) {
  renderColumn(
    els.colMessages,
    logs.messages,
    els.hdrMessages,
    renderMessageEntry,
  );
  renderColumn(
    els.colThinking,
    logs.thinking,
    els.hdrThinking,
    renderThinkingEntry,
  );
  renderToolColumn(els.colTooluse, logs.toolUse, els.hdrTooluse);
}

// ---- Meta bar 渲染 ----

function renderSkillTag(s) {
  const desc = s.description ? escapeHtml(s.description) : "";
  const tip = desc ? `<span class="tag-tip">${desc}</span>` : "";
  return `<span class="tag skill">${escapeHtml(s.name)}${tip}</span>`;
}

function renderToolTag(t) {
  const desc = t.description ? escapeHtml(t.description) : "";
  const params = t.parameters
    ? "\n\nParams: " + escapeHtml(JSON.stringify(t.parameters, null, 2))
    : "";
  const tipContent = (desc + params).trim();
  const tip = tipContent ? `<span class="tag-tip">${tipContent}</span>` : "";
  return `<span class="tag tool">${escapeHtml(t.name)}${tip}</span>`;
}

function tagGroupHtml(label, items, renderFn, cssClass) {
  if (!items || items.length === 0)
    return `<div class="meta-item"><span class="meta-label">${label}</span> <span class="meta-val" style="opacity:0.3">-</span></div>`;
  return `<div class="tag-group">
    <span class="tag-toggle" data-group="${cssClass}" onclick="this.classList.toggle('open');this.nextElementSibling.classList.toggle('show')">
      <span class="meta-label">${label}</span>
      <span class="meta-val">${items.length}</span>
      <span class="arrow">&#9656;</span>
    </span>
    <div class="tag-dropdown">${items.map(renderFn).join("")}</div>
  </div>`;
}

export function renderMetaBar(barEl, data) {
  const skills = data.agentSkills || data.skills || [];
  const tools = data.agentTools || data.tools || [];

  barEl.innerHTML = `
    <div class="meta-item"><span class="meta-label">Origin</span> <span class="meta-val">${data.origin?.label || "-"}</span></div>
    <div class="meta-sep"></div>
    <div class="meta-item"><span class="meta-label">Model</span> <span class="meta-val">${data.modelProvider}/${data.model}</span></div>
    <div class="meta-sep"></div>
    <div class="meta-item">
      <span class="meta-label">Tokens</span>
      <span class="meta-val" style="color:#5c9eff">&#8595;${formatTokens(data.inputTokens)}</span>
      <span class="meta-val" style="color:#b388ff">&#8593;${formatTokens(data.outputTokens)}</span>
      <span class="meta-val" style="opacity:0.4">&#931;${formatTokens(data.totalTokens)}</span>
    </div>
    <div class="meta-sep"></div>
    ${tagGroupHtml("Skills", skills, renderSkillTag, "skill")}
    ${tagGroupHtml("Tools", tools, renderToolTag, "tool")}
  `;

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".tag-group")) {
      barEl.querySelectorAll(".tag-toggle.open").forEach((el) => {
        el.classList.remove("open");
        el.nextElementSibling.classList.remove("show");
      });
    }
  });
}

// ---- Log section 渲染 ----

export function renderLogSection(sectionEl) {
  sectionEl.innerHTML = `
    <div class="log-columns">
      <div class="log-column">
        <div class="log-col-header col-messages" id="hdr-messages">
          <span class="col-icon">&#128172;</span> Messages <span class="col-count"></span>
        </div>
        <div class="log-container" id="col-messages"><div class="log-empty">No entries yet</div></div>
      </div>
      <div class="log-column">
        <div class="log-col-header col-thinking" id="hdr-thinking">
          <span class="col-icon">&#128161;</span> Thinking <span class="col-count"></span>
        </div>
        <div class="log-container" id="col-thinking"><div class="log-empty">No entries yet</div></div>
      </div>
      <div class="log-column">
        <div class="log-col-header col-tooluse" id="hdr-tooluse">
          <span class="col-icon">&#9881;</span> Tool Use <span class="col-count"></span>
        </div>
        <div class="log-container" id="col-tooluse"><div class="log-empty">No entries yet</div></div>
      </div>
    </div>
  `;

  return {
    colMessages: document.getElementById("col-messages"),
    colThinking: document.getElementById("col-thinking"),
    colTooluse: document.getElementById("col-tooluse"),
    hdrMessages: document.getElementById("hdr-messages"),
    hdrThinking: document.getElementById("hdr-thinking"),
    hdrTooluse: document.getElementById("hdr-tooluse"),
  };
}

export function updateStateBadge(state) {
  const el = document.querySelector(".page-header .state-badge");
  if (el && state) {
    el.className = `state-badge state-${state}`;
    el.textContent = state;
  }
}

/**
 * 刷新页面上所有 .entry-time 元素的相对时间文本。
 * 只在文本真正变化时写入 DOM，避免无效更新。
 */
export function refreshTimeLabels() {
  document.querySelectorAll(".entry-time[data-ts]").forEach((el) => {
    const ts = Number(el.dataset.ts);
    if (!ts) return;
    const text = timeAgo(ts);
    if (el.textContent !== text) el.textContent = text;
  });
}

/**
 * 启动自适应时间刷新定时器。
 * - 每秒检查一次，只在文本实际变化时写入 DOM。
 * - 秒级条目自然每秒变化（"45s ago" → "46s ago"）
 * - 分钟级条目自然每 ~60 秒才变化一次
 * - 小时/天级条目更低频
 * @returns {() => void} 停止定时器
 */
export function startTimeTicker() {
  const id = setInterval(refreshTimeLabels, 1000);
  return () => clearInterval(id);
}
