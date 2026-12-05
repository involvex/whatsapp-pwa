#!/usr/bin/env bun
/**
 * Start gateway (if free) then Electron. Cross-platform (Windows-friendly).
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isPortOpen, startGateway, DEFAULT_PORT } from "../apps/gateway/src/index.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lan = process.argv.includes("--lan");

let gatewayClose: (() => Promise<void>) | null = null;

if (!(await isPortOpen("127.0.0.1", DEFAULT_PORT))) {
  const handle = await startGateway({
    lan,
    port: DEFAULT_PORT,
    dataDir: path.join(root, ".data"),
  });
  if (handle) gatewayClose = handle.close;
} else {
  console.log(`[dev-desktop] gateway already on :${DEFAULT_PORT}`);
}

const electron = spawn("bun", ["run", "--cwd", "apps/desktop", "dev"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
});

const shutdown = async () => {
  electron.kill("SIGTERM");
  if (gatewayClose) await gatewayClose();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

electron.on("exit", (code) => {
  void (async () => {
    if (gatewayClose) await gatewayClose();
    process.exit(code ?? 0);
  })();
});
