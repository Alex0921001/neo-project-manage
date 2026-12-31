/**
 * 桌面端开发调试启动器（免打包、免安装）：
 *   1. 源码启动桌面本地服务（读取真实数据目录，不写发现文件/指针，不影响已安装版）
 *   2. 启动 Vite 开发服务器（/api、/icons 代理到本地服务，前端改动热更新）
 *   3. 启动 Electron 源码窗口加载 Vite 地址（独立 userData，不与已安装版单实例锁冲突）
 *
 * 用法：node desktop/dev.mjs
 * 退出：托盘右键「退出」（或终端 Ctrl+C），会一并停掉 Vite 与本地服务。
 */
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startDesktopServer } from "./server.js";
import { resolveDataDir } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`等待服务就绪超时: ${url}`);
}

const dataDir = process.env.NEO_PM_DEV_DATA_DIR ? path.resolve(process.env.NEO_PM_DEV_DATA_DIR) : resolveDataDir();
const backend = await startDesktopServer({
  dataDir,
  uiDir: path.join(__dirname, "ui-dist"),
  writeDiscovery: false,
});
console.log(`[dev] backend: ${backend.url}  dataDir: ${dataDir}`);

const vitePort = await freePort();
const viteBin = path.join(ROOT, "frontend", "node_modules", "vite", "bin", "vite.js");
const vite = spawn(
  process.execPath,
  [viteBin, "--host", "127.0.0.1", "--port", String(vitePort), "--strictPort"],
  {
    cwd: path.join(ROOT, "frontend"),
    env: { ...process.env, NEO_PM_DEV_BACKEND: backend.url },
    stdio: ["ignore", "pipe", "pipe"],
  }
);
vite.stdout.on("data", (d) => process.stdout.write(`[vite] ${d}`));
vite.stderr.on("data", (d) => process.stderr.write(`[vite] ${d}`));

let electron = null;
let closing = false;
async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  try { electron?.kill(); } catch { /* ignore */ }
  try { vite.kill(); } catch { /* ignore */ }
  try { await backend.close(); } catch { /* ignore */ }
  process.exit(code);
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

try {
  const viteUrl = `http://127.0.0.1:${vitePort}/`;
  await waitForHttp(`${viteUrl}index.html`);
  console.log(`[dev] vite: ${viteUrl}`);
  const devUrl = `${viteUrl}index.html?desktop=1&token=${encodeURIComponent(backend.token)}`;
  const electronBin = path.join(__dirname, "node_modules", "electron", "dist", "electron.exe");
  // 可选远程调试端口（NEO_PM_DEV_DEBUG_PORT=9222），便于自动化验证，仅开发模式生效
  const debugPort = process.env.NEO_PM_DEV_DEBUG_PORT ? String(process.env.NEO_PM_DEV_DEBUG_PORT) : "";
  const args = [...(debugPort ? [`--remote-debugging-port=${debugPort}`] : []), __dirname, `--dev-url=${devUrl}`];
  electron = spawn(electronBin, args, { stdio: "inherit" });
  electron.on("exit", (code) => shutdown(code ?? 0));
} catch (err) {
  console.error("[dev] 启动失败:", err?.message || err);
  await shutdown(1);
}
