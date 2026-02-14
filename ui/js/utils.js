// ---- 共享工具函数（纯函数，无 DOM / 无副作用） ----

export function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatTokens(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}

export function stateBadge(state) {
  return `<span class="state-badge state-${state}">${state}</span>`;
}

/**
 * 将时间戳格式化为相对时间或绝对时间。
 * @param {number|string} ts  epoch ms (number) 或 ISO 字符串
 * @returns {string}
 */
export function timeAgo(ts) {
  const now = Date.now();
  const t = typeof ts === "number" ? ts : new Date(ts).getTime();
  if (!t || isNaN(t)) return "";

  const diffSec = Math.max(0, Math.floor((now - t) / 1000));

  // < 2 分钟：用秒
  if (diffSec < 120) return `${diffSec}s ago`;

  // < 60 分钟：用分钟
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  // < 24 小时：用小时
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;

  // < 30 天：用天
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;

  // >= 30 天：按浏览器时区展示绝对时间
  const d = new Date(t);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * 从 entry 中提取时间戳 (ms)
 */
export function getEntryTimestamp(entry) {
  // message.timestamp 是 epoch ms
  if (entry.message?.timestamp) return entry.message.timestamp;
  // fallback: 顶层 timestamp 是 ISO string
  if (entry.timestamp) return new Date(entry.timestamp).getTime();
  return 0;
}
