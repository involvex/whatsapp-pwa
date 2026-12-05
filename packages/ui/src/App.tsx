import { useCallback, useEffect, useMemo, useState } from "react";
import ChatList from "./components/ChatList";
import ContactsPanel from "./components/ContactsPanel";
import GatewaySettings from "./components/GatewaySettings";
import MessageThread from "./components/MessageThread";
import PairingScreen from "./components/PairingScreen";
import { signalExpoReady } from "./lib/bridge";
import {
  GatewayClient,
  loadGatewaySettings,
  resolveGatewayUrl,
  saveGatewaySettings,
} from "./lib/gateway";
import { isExpoAndroid } from "./lib/platform";
import { applyTheme, resolveTheme, type ThemeMode } from "./lib/theme";
import type {
  ChatSummary,
  ContactSummary,
  MessageView,
  SessionSnapshot,
} from "./lib/whatsapp-types";

type View = "chats" | "contacts" | "settings";

function fileToBase64(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve({
        dataBase64: comma >= 0 ? result.slice(comma + 1) : result,
        mimeType: file.type || "image/jpeg",
      });
    };
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const initial = loadGatewaySettings();
  const [gatewayUrl, setGatewayUrl] = useState(initial.url);
  const [gatewayToken, setGatewayToken] = useState(initial.token);
  const [client, setClient] = useState(() => new GatewayClient(initial.url, initial.token));
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [session, setSession] = useState<SessionSnapshot | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [contacts, setContacts] = useState<ContactSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageView[]>([]);
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<View>("chats");
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => resolveTheme());
  const [error, setError] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);

  useEffect(() => {
    if (isExpoAndroid()) signalExpoReady();
    void resolveGatewayUrl().then((url) => {
      if (localStorage.getItem("whatsapp-pwa:gateway-url")) return;
      setGatewayUrl((current) => (url !== current ? url : current));
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const next = new GatewayClient(gatewayUrl, gatewayToken);
    setClient(next);

    const boot = async () => {
      const ok = await next.health();
      if (cancelled) return;
      setReachable(ok);
      if (!ok) {
        setSession(null);
        return;
      }
      try {
        const snap = await next.getSession();
        if (cancelled) return;
        setSession(snap);
        const chatRes = await next.getChats();
        if (cancelled) return;
        setChats(chatRes.chats);
        const contactRes = await next.getContacts();
        if (cancelled) return;
        setContacts(contactRes.contacts);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load session");
      }
    };

    void boot();
    next.connectEvents();
    const off = next.onEvent((event) => {
      if (event.type === "session") setSession(event.payload);
      if (event.type === "chats") setChats(event.payload);
      if (event.type === "contacts") setContacts(event.payload);
      if (event.type === "error") setError(event.payload.message);
    });

    return () => {
      cancelled = true;
      off();
      next.disconnectEvents();
    };
  }, [gatewayUrl, gatewayToken, reconnectTick]);

  const loadThread = useCallback(
    async (chatId: string) => {
      setActiveChatId(chatId);
      setMobileShowThread(true);
      setView("chats");
      try {
        const res = await client.getMessages(chatId);
        setMessages(res.messages);
        const unread = res.messages.filter((m) => !m.fromMe).map((m) => m.id);
        if (unread.length) void client.markRead(chatId, unread.slice(-20));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load messages");
      }
    },
    [client],
  );

  useEffect(() => {
    const off = client.onEvent((event) => {
      if (event.type !== "message") return;
      if (event.payload.chatId !== activeChatId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === event.payload.id)) {
          return prev.map((m) => (m.id === event.payload.id ? event.payload : m));
        }
        return [...prev, event.payload];
      });
    });
    return off;
  }, [client, activeChatId]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId],
  );

  const onSaveSettings = (url: string, token: string) => {
    saveGatewaySettings(url, token);
    setGatewayUrl(url);
    setGatewayToken(token);
    setView("chats");
    setReachable(null);
  };

  const onSendText = async (text: string) => {
    if (!activeChatId) return;
    await client.sendText(activeChatId, text);
  };

  const onSendImage = async (file: File, caption?: string) => {
    if (!activeChatId) return;
    const { dataBase64, mimeType } = await fileToBase64(file);
    await client.sendImage(activeChatId, dataBase64, mimeType, caption);
  };

  const setMode = (mode: ThemeMode) => {
    applyTheme(mode);
    setTheme(mode);
  };

  if (reachable === false) {
    return (
      <div className="shell center">
        <div className="pairing-card">
          <h1>Gateway unreachable</h1>
          <p className="lede">Start the companion session on this machine, then reload.</p>
          <pre className="code">bun run gateway</pre>
          <p className="muted small">Tried {gatewayUrl}</p>
          <div className="row">
            <button type="button" onClick={() => setView("settings")}>
              Gateway settings
            </button>
            <button
              type="button"
              onClick={() => {
                setReachable(null);
                setReconnectTick((n) => n + 1);
              }}
            >
              Retry
            </button>
          </div>
          {view === "settings" ? (
            <GatewaySettings
              url={gatewayUrl}
              token={gatewayToken}
              onSave={onSaveSettings}
              onClose={() => setView("chats")}
              onLogout={() => undefined}
              canLogout={false}
            />
          ) : null}
        </div>
      </div>
    );
  }

  if (reachable === null) {
    return (
      <div className="shell center">
        <p className="muted">Connecting to gateway…</p>
      </div>
    );
  }

  if (session && session.status !== "open") {
    return (
      <div className="shell">
        <header className="topbar">
          <strong>WhatsApp PWA</strong>
          <div className="row">
            <button
              type="button"
              className="ghost"
              onClick={() => setMode(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? "Light" : "Dark"}
            </button>
            <button type="button" className="ghost" onClick={() => setView("settings")}>
              Settings
            </button>
          </div>
        </header>
        {view === "settings" ? (
          <GatewaySettings
            url={gatewayUrl}
            token={gatewayToken}
            onSave={onSaveSettings}
            onClose={() => setView("chats")}
            onLogout={() => void client.logout()}
            canLogout
          />
        ) : (
          <PairingScreen session={session} gatewayUrl={gatewayUrl} />
        )}
      </div>
    );
  }

  return (
    <div className={`shell app-shell ${mobileShowThread ? "show-thread" : ""}`}>
      <aside className="sidebar">
        <header className="topbar">
          <strong>Chats</strong>
          <div className="row">
            <button
              type="button"
              className="ghost"
              onClick={() => setView("contacts")}
              title="Contacts"
            >
              👤
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => setView("settings")}
              title="Settings"
            >
              ⚙
            </button>
          </div>
        </header>
        {view === "contacts" ? (
          <ContactsPanel
            contacts={contacts}
            onClose={() => setView("chats")}
            onOpen={(id) => void loadThread(id)}
          />
        ) : view === "settings" ? (
          <GatewaySettings
            url={gatewayUrl}
            token={gatewayToken}
            onSave={onSaveSettings}
            onClose={() => setView("chats")}
            onLogout={() => void client.logout()}
            canLogout
          />
        ) : (
          <ChatList
            chats={chats}
            activeId={activeChatId}
            filter={filter}
            onFilter={setFilter}
            onSelect={(id) => void loadThread(id)}
          />
        )}
      </aside>
      <main className="main-pane">
        <MessageThread
          chat={activeChat}
          messages={messages}
          mediaUrl={(chatId, messageId) => client.mediaUrl(chatId, messageId)}
          onBack={() => setMobileShowThread(false)}
          onSendText={onSendText}
          onSendImage={onSendImage}
        />
      </main>
      {error ? (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
