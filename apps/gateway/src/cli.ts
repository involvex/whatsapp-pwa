#!/usr/bin/env bun
import path from "node:path";
import { startGateway } from "./index.ts";

const args = process.argv.slice(2);
const lan = args.includes("--lan");
const portArg = args.find((a) => a.startsWith("--port="));
const port = portArg ? Number(portArg.split("=")[1]) : 8787;
const dataDir = path.resolve(process.cwd(), ".data");

const handle = await startGateway({ lan, port, dataDir });
if (!handle) {
  console.log("[gateway] another gateway is already running on this port");
  process.exit(0);
}

const shutdown = async () => {
  await handle.close();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
