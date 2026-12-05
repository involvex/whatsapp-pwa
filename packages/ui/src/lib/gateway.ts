import type {
  ChatSummary,
  ContactSummary,
  MessageView,
  SessionEvent,
  SessionSnapshot,
} from "./whatsapp-types";

const STORAGE_URL = "whatsapp-pwa:gateway-url";
const STORAGE_TOKEN = "whatsapp-pwa:gateway-token";

export function defaultGatewayHttpUrl(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:8787";
  const { hostname, protocol, port, origin } = window.location;
  // Web Vite only: same-origin /gateway proxy (see apps/web/vite.config.ts)
  if (port === "5173" || port === "5174") {
    return `${origin}/gateway`;
  }
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return "http://127.0.0.1:8787";
  }
  // Same host as the Vite/dev server (LAN IP for Android URL mode) — direct gateway port
  const proto = protocol === "https:" ? "https:" : "http:";
  return `${proto}//${hostname}:8787`;
}

export function loadGatewaySettings(): { url: string; token: string } {
  const storedUrl = localStorage.getItem(STORAGE_URL)?.trim();
  const storedToken = localStorage.getItem(STORAGE_TOKEN)?.trim() ?? "";
  return {
    url: storedUrl || defaultGatewayHttpUrl(),
    token: storedToken,
  };
}

/** Prefer Electron-exposed origin when available (async). */
export async function resolveGatewayUrl(): Promise<string> {
  const stored = localStorage.getItem(STORAGE_URL)?.trim();
  if (stored) return stored;
  try {
    const fromDesktop = await window.magicDesktop?.getGatewayOrigin?.();
    if (fromDesktop) return fromDesktop;
  } catch {
    // ignore
  }
  return defaultGatewayHttpUrl();
}

export function saveGatewaySettings(url: string, token: string): void {
  localStorage.setItem(STORAGE_URL, url.trim());
  if (token.trim()) localStorage.setItem(STORAGE_TOKEN, token.trim());
  else localStorage.removeItem(STORAGE_TOKEN);
}

function authHeaders(token: string): HeadersInit {
  if (!token) return {};
  return {
    Authorization: `Bearer ${token}`,
    "X-Gateway-Token": token,
  };
}

export class GatewayClient {
  url: string;
  token: string;
  private ws: WebSocket | null = null;
  private listeners = new Set<(event: SessionEvent) => void>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/$/, "");
    this.token = token;
  }

  onEvent(handler: (event: SessionEvent) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  private emit(event: SessionEvent): void {
    for (const handler of this.listeners) handler(event);
  }

  private wsUrl(): string {
    const base = this.url.startsWith("http")
      ? this.url
      : `${window.location.origin}${this.url.startsWith("/") ? "" : "/"}${this.url}`;
    const u = new URL(base);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    // Preserve /gateway prefix when using Vite proxy
    const path = u.pathname.replace(/\/$/, "");
    u.pathname = `${path}/events`.replace(/\/+/g, "/");
    u.search = "";
    if (this.token) u.searchParams.set("token", this.token);
    return u.toString();
  }

  connectEvents(): void {
    this.disconnectEvents();
    const ws = new WebSocket(this.wsUrl());
    this.ws = ws;
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(String(ev.data)) as SessionEvent;
        this.emit(data);
      } catch {
        // ignore
      }
    };
    ws.onclose = () => {
      this.ws = null;
      this.reconnectTimer = setTimeout(() => this.connectEvents(), 2000);
    };
    ws.onerror = () => {
      ws.close();
    };
  }

  disconnectEvents(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }

  private async request<T>(pathname: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.url}${pathname}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(this.token),
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        // ignore
      }
      throw new Error(message);
    }
    return (await res.json()) as T;
  }

  async health(): Promise<boolean> {
    try {
      await this.request<{ ok: boolean }>("/health");
      return true;
    } catch {
      return false;
    }
  }

  getSession(): Promise<SessionSnapshot> {
    return this.request("/session");
  }

  getChats(): Promise<{ chats: ChatSummary[] }> {
    return this.request("/chats");
  }

  getContacts(q = ""): Promise<{ contacts: ContactSummary[] }> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : "";
    return this.request(`/contacts${qs}`);
  }

  getMessages(chatId: string): Promise<{ chatId: string; messages: MessageView[] }> {
    return this.request(`/chats/${encodeURIComponent(chatId)}/messages`);
  }

  sendText(chatId: string, text: string): Promise<{ message: MessageView | null }> {
    return this.request("/messages/text", {
      method: "POST",
      body: JSON.stringify({ chatId, text }),
    });
  }

  sendImage(
    chatId: string,
    dataBase64: string,
    mimeType: string,
    caption?: string,
  ): Promise<{ message: MessageView | null }> {
    return this.request("/messages/image", {
      method: "POST",
      body: JSON.stringify({ chatId, dataBase64, mimeType, caption }),
    });
  }

  markRead(chatId: string, messageIds: string[]): Promise<{ ok: boolean }> {
    return this.request("/chats/read", {
      method: "POST",
      body: JSON.stringify({ chatId, messageIds }),
    });
  }

  logout(): Promise<{ ok: boolean }> {
    return this.request("/logout", { method: "POST", body: "{}" });
  }

  mediaUrl(chatId: string, messageId: string): string {
    const base = `${this.url}/media/${encodeURIComponent(chatId)}/${encodeURIComponent(messageId)}`;
    if (!this.token) return base;
    return `${base}?token=${encodeURIComponent(this.token)}`;
  }
}
