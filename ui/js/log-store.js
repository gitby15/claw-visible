// ---- 会话日志仓库（模型层，无 DOM） ----

/**
 * LogStore 将 MessageEntry 按类型分发到三个列表：
 * messages（用户消息 + assistant 文本）、thinking、toolUse。
 */
export class LogStore {
  messages = [];
  thinking = [];
  toolUse = [];

  /** @type {(() => void) | null} 数据变更回调 */
  onChange = null;

  /** 追加一批 entries（已过滤为 type==="message"） */
  appendEntries(entries) {
    let changed = false;
    for (const entry of entries) {
      if (entry.type !== "message") continue;
      this._dispatch(entry);
      changed = true;
    }
    if (changed) this.onChange?.();
  }

  /** 按 role 和 content block 类型分发到对应列表 */
  _dispatch(entry) {
    const { role, content } = entry.message;

    if (role === "user") {
      this.messages.push(entry);
      return;
    }

    if (role === "toolResult") {
      this.toolUse.push(entry);
      return;
    }

    if (role === "assistant") {
      const textBlocks = (content || []).filter(
        (b) => b.type === "text" || b.type === "image",
      );
      const thinkBlocks = (content || []).filter((b) => b.type === "thinking");
      const toolBlocks = (content || []).filter((b) => b.type === "toolCall");

      if (textBlocks.length) {
        this.messages.push({
          ...entry,
          message: { ...entry.message, content: textBlocks },
        });
      }
      if (thinkBlocks.length) {
        this.thinking.push({
          ...entry,
          message: { ...entry.message, content: thinkBlocks },
        });
      }
      if (toolBlocks.length) {
        this.toolUse.push({
          ...entry,
          message: { ...entry.message, content: toolBlocks },
        });
      }
    }
  }
}
