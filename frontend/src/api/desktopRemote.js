/**
 * 启动时探测桌面服务：
 * 插件在后端路由 /api/desktop-endpoint 读取 app-data/desktop-service.json，
 * 拿到本地服务地址与令牌后，把前端请求切到桌面端（同数据源），
 * 探测不到则继续使用插件自己的本地数据。
 */
import { RUNTIME, runtimeSession, setRemoteDesktop } from "./runtime.js";

export async function initDesktopRemote() {
  if (typeof window === "undefined") return false;
  if (RUNTIME.mode !== "v2" && RUNTIME.mode !== "v1") return false;
  try {
    const session = runtimeSession();
    const headers = {};
    if (session) headers[RUNTIME.sessionHeader] = session;
    const base = `${window.location.origin}${RUNTIME.apiPrefix}api/desktop-endpoint`;
    const url = session
      ? `${base}?${RUNTIME.sessionQuery}=${encodeURIComponent(session)}`
      : base;
    const init = { headers, cache: "no-store" };
    try { init.signal = AbortSignal.timeout(15000); } catch { /* 旧内核无超时信号 */ }
    const res = await fetch(url, init);
    if (!res.ok) return false;
    const json = await res.json();
    if (json?.ok && json.data?.url && json.data?.token) {
      setRemoteDesktop(json.data.url, json.data.token);
      console.info("[neo-pm] 已连接桌面服务:", json.data.url);
      return true;
    }
  } catch (e) {
    console.warn("[neo-pm] 桌面服务未连接，使用插件本地数据:", e?.message || e);
  }
  return false;
}
