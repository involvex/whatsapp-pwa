import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { WhatsAppSession, type SessionEvent } from "@whatsapp-pwa/session";
import { isPortOpen } from "./port.ts";

export type GatewayOptions = {
  dataDir?: string;
  port?: number;
  /** Bind 0.0.0.0 and require bearer token */
  lan?: boolean;
  host?: string;
};

export type GatewayHandle = {
  port: number;
  host: string;
  token: string | null;
  url: string;
  close: () => Promise<void>;
};

const DEFAULT_PORT = 8787;

function cors(res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Gateway-Token");
}

function json(res: ServerResponse, status: number, body: unknown): void {
  cors(res);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
  const buf = await readBody(req);
  if (!buf.length) return {} as T;
  return JSON.parse(buf.toString("utf8")) as T;
}

function pickLanHost(): string {
  const nets = networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
  }
  return "0.0.0.0";
}

async function ensureToken(dataDir: string, lan: boolean): Promise<string | null> {
  if (!lan) return null;
  await mkdir(dataDir, { recursive: true });
  const tokenPath = path.join(dataDir, "gateway-token");
  try {
    const existing = (await readFile(tokenPath, "utf8")).trim();
    if (existing) return existing;
  } catch {
    // create
  }
  const token = randomBytes(24).toString("hex");
  await writeFile(tokenPath, `${token}\n`, { mode: 0o600 });
  return token;
}

function authOk(req: IncomingMessage, token: string | null, url?: URL): boolean {
  if (!token) return true;
  const header = req.headers.authorization ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const alt = String(req.headers["x-gateway-token"] ?? "").trim();
  const query = url?.searchParams.get("token")?.trim() ?? "";
  return bearer === token || alt === token || query === token;
}

export async function startGateway(opts: GatewayOptions = {}): Promise<GatewayHandle | null> {
  const port = opts.port ?? DEFAULT_PORT;
  const lan = Boolean(opts.lan);
  const host = opts.host ?? (lan ? "0.0.0.0" : "127.0.0.1");
  const dataDir = opts.dataDir ?? path.resolve(process.cwd(), ".data");

  const probeHost = host === "0.0.0.0" ? "127.0.0.1" : host;
  if (await isPortOpen(probeHost, port)) {
    console.log(`[gateway] port ${port} already in use — attaching as client only`);
    return null;
  }

  const token = await ensureToken(dataDir, lan);
  const clients = new Set<WebSocket>();

  const broadcast = (event: SessionEvent): void => {
    const raw = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState === ws.OPEN) ws.send(raw);
    }
  };

  const session = new WhatsAppSession({
    dataDir: path.join(dataDir, "session"),
    onEvent: broadcast,
  });

  const server = createServer(async (req, res) => {
    cors(res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (!authOk(req, token, url)) {
      json(res, 401, { error: "unauthorized" });
      return;
    }

    try {
      if (req.method === "GET" && url.pathname === "/health") {
        json(res, 200, { ok: true, lan, port });
        return;
      }

      if (req.method === "GET" && url.pathname === "/session") {
        json(res, 200, session.getSnapshot());
        return;
      }

      if (req.method === "GET" && url.pathname === "/chats") {
        json(res, 200, { chats: session.listChats() });
        return;
      }

      if (req.method === "GET" && url.pathname === "/contacts") {
        const q = url.searchParams.get("q") ?? "";
        json(res, 200, { contacts: session.listContacts(q) });
        return;
      }

      if (
        req.method === "GET" &&
        url.pathname.startsWith("/chats/") &&
        url.pathname.endsWith("/messages")
      ) {
        const chatId = decodeURIComponent(
          url.pathname.slice("/chats/".length, -"/messages".length),
        );
        const limit = Number(url.searchParams.get("limit") ?? "80");
        json(res, 200, { chatId, messages: session.getMessages(chatId, limit) });
        return;
      }

      if (req.method === "GET" && url.pathname.startsWith("/media/")) {
        const rest = url.pathname.slice("/media/".length);
        const [chatEnc, msgId] = rest.split("/");
        const chatId = decodeURIComponent(chatEnc ?? "");
        if (!chatId || !msgId) {
          json(res, 400, { error: "chatId and messageId required" });
          return;
        }
        const media = await session.downloadMedia(chatId, msgId);
        if (!media) {
          json(res, 404, { error: "media not found" });
          return;
        }
        cors(res);
        res.writeHead(200, {
          "Content-Type": media.mime,
          "Cache-Control": "private, max-age=3600",
        });
        res.end(media.buffer);
        return;
      }

      if (req.method === "POST" && url.pathname === "/messages/text") {
        const body = await readJson<{ chatId?: string; text?: string }>(req);
        if (!body.chatId || !body.text) {
          json(res, 400, { error: "chatId and text required" });
          return;
        }
        const message = await session.sendText(body.chatId, body.text);
        json(res, 200, { message });
        return;
      }

      if (req.method === "POST" && url.pathname === "/messages/image") {
        const body = await readJson<{
          chatId?: string;
          dataBase64?: string;
          mimeType?: string;
          caption?: string;
        }>(req);
        if (!body.chatId || !body.dataBase64) {
          json(res, 400, { error: "chatId and dataBase64 required" });
          return;
        }
        const buffer = Buffer.from(body.dataBase64, "base64");
        const message = await session.sendImage(
          body.chatId,
          buffer,
          body.mimeType ?? "image/jpeg",
          body.caption,
        );
        json(res, 200, { message });
        return;
      }

      if (req.method === "POST" && url.pathname === "/chats/read") {
        const body = await readJson<{ chatId?: string; messageIds?: string[] }>(req);
        if (!body.chatId) {
          json(res, 400, { error: "chatId required" });
          return;
        }
        await session.markRead(body.chatId, body.messageIds ?? []);
        json(res, 200, { ok: true });
        return;
      }

      if (req.method === "POST" && url.pathname === "/logout") {
        await session.logout();
        json(res, 200, { ok: true });
        return;
      }

      json(res, 404, { error: "not found" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "request failed";
      json(res, 500, { error: message });
    }
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (url.pathname !== "/events") {
      socket.destroy();
      return;
    }
    if (!authOk(req, token, url)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.add(ws);
      ws.send(JSON.stringify({ type: "session", payload: session.getSnapshot() }));
      ws.send(JSON.stringify({ type: "chats", payload: session.listChats() }));
      ws.send(JSON.stringify({ type: "contacts", payload: session.listContacts() }));
      ws.on("close", () => clients.delete(ws));
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(port, host, () => resolve());
  });

  await session.start();

  const displayHost = lan ? pickLanHost() : "127.0.0.1";
  const url = `http://${displayHost}:${port}`;
  console.log(`[gateway] listening on ${url}`);
  if (token) {
    console.log(`[gateway] LAN token (also in .data/gateway-token): ${token}`);
  }

  return {
    port,
    host,
    token,
    url,
    close: async () => {
      for (const ws of clients) ws.close();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

export { isPortOpen, DEFAULT_PORT };
