// ---- WebSocket 连接管理（传输层，无 DOM） ----

/**
 * 创建自动重连的 WebSocket 连接
 * @param {object} handlers
 * @param {(data: any) => void} handlers.onMessage  - 收到消息回调（已 JSON.parse）
 * @param {() => void}          [handlers.onOpen]    - 连接成功回调
 * @param {() => void}          [handlers.onClose]   - 断开回调
 * @param {number}              [reconnectMs=2000]   - 重连间隔
 * @returns {{ close: () => void }} 手动关闭句柄
 */
export function createWs(handlers, reconnectMs = 2000) {
  let ws = null;
  let closed = false;

  function connect() {
    ws = new WebSocket(`ws://${location.host}/ws`);

    ws.onopen = () => {
      handlers.onOpen?.();
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handlers.onMessage(data);
      } catch {
        // 忽略非 JSON 消息
      }
    };

    ws.onclose = () => {
      handlers.onClose?.();
      if (!closed) setTimeout(connect, reconnectMs);
    };

    ws.onerror = () => ws.close();
  }

  connect();

  return {
    close() {
      closed = true;
      ws?.close();
    },
  };
}
