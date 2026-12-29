import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const viteBin = path.join(ROOT, "frontend", "node_modules", "vite", "bin", "vite.js");

execFileSync(process.execPath, [viteBin, "build"], {
  cwd: path.join(ROOT, "frontend"),
  env: { ...process.env, NEO_PM_DESKTOP_BUILD: "1" },
  stdio: "inherit",
});
