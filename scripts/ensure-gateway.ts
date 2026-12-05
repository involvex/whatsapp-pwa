#!/usr/bin/env bun
/**
 * Start the WhatsApp gateway if port 8787 is free.
 * Used by `bun run dev` / `dev:web` so the UI has a backend.
 */
import path from "node:path";
import { startGateway, isPortOpen, DEFAULT_PORT } from "../apps/gateway/src/index.ts";

const lan = process.argv.includes("--lan");
const port = DEFAULT_PORT;
const open = await isPortOpen("127.0.0.1", port);
if (open) {
  console.log(`[ensure-gateway] already running on :${port}`);
  process.exit(0);
}

const handle = await startGateway({
  lan,
  port,
  dataDir: path.resolve(process.cwd(), ".data"),
});

if (!handle) {
  process.exit(0);
}

// Keep process alive; parent scripts spawn this in background.
await new Promise(() => {});
