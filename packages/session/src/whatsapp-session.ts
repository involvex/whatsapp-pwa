import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Boom } from "@hapi/boom";
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type WASocket,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import { FileStore } from "./store.ts";
import type {
  ChatSummary,
  ContactSummary,
  MessageView,
  SessionEvent,
  SessionSnapshot,
  SessionStatus,
} from "./types.ts";

export type WhatsAppSessionOptions = {
  dataDir: string;
  onEvent?: (event: SessionEvent) => void;
};

export class WhatsAppSession {
  readonly dataDir: string;
  readonly store: FileStore;
  private sock: WASocket | null = null;
  private status: SessionStatus = "idle";
  private qrDataUrl: string | null = null;
  private me: SessionSnapshot["me"] = null;
  private connecting = false;
  private readonly onEvent?: (event: SessionEvent) => void;
  private readonly logger = pino({ level: "silent" });

  constructor(opts: WhatsAppSessionOptions) {
    this.dataDir = opts.dataDir;
    this.store = new FileStore(path.join(opts.dataDir, "store"));
    this.onEvent = opts.onEvent;
  }

  private emit(event: SessionEvent): void {
    this.onEvent?.(event);
  }

  private snapshot(): SessionSnapshot {
    return {
      status: this.status,
      qrDataUrl: this.qrDataUrl,
      me: this.me,
      chatCount: this.store.chatCount(),
      contactCount: this.store.contactCount(),
    };
  }

  private emitSession(): void {
    this.emit({ type: "session", payload: this.snapshot() });
  }

  private emitChats(): void {
    this.emit({ type: "chats", payload: this.store.listChats() });
  }

  private emitContacts(): void {
    this.emit({ type: "contacts", payload: this.store.listContacts() });
  }

  getSnapshot(): SessionSnapshot {
    return this.snapshot();
  }

  listChats(): ChatSummary[] {
    return this.store.listChats();
  }

  listContacts(query?: string): ContactSummary[] {
    return this.store.listContacts(query);
  }

  getMessages(chatId: string, limit?: number): MessageView[] {
    return this.store.getMessages(chatId, limit);
  }

  async start(): Promise<void> {
    if (this.connecting || this.status === "open" || this.status === "qr") return;
    this.connecting = true;
    await mkdir(this.dataDir, { recursive: true });
    await this.store.load();
    await this.connect();
    this.connecting = false;
  }

  private async connect(): Promise<void> {
    const authDir = path.join(this.dataDir, "auth");
    await mkdir(authDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(authDir);

    this.status = "connecting";
    this.qrDataUrl = null;
    this.emitSession();

    const sock = makeWASocket({
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, this.logger),
      },
      logger: this.logger,
      syncFullHistory: false,
      getMessage: async (key) => {
        return this.store.getMessage(key)?.message ?? undefined;
      },
    });
    this.sock = sock;

    sock.ev.process(async (events) => {
      if (events["creds.update"]) {
        await saveCreds();
      }

      if (events["connection.update"]) {
        const { connection, lastDisconnect, qr } = events["connection.update"];
        if (qr) {
          this.status = "qr";
          this.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320 });
          this.emitSession();
        }
        if (connection === "open") {
          this.status = "open";
          this.qrDataUrl = null;
          const id = sock.user?.id;
          this.me = id ? { id, name: sock.user?.name } : null;
          this.emitSession();
          this.emitChats();
          this.emitContacts();
        }
        if (connection === "close") {
          const code = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
          const loggedOut = code === DisconnectReason.loggedOut;
          this.sock = null;
          if (loggedOut) {
            this.status = "logged_out";
            this.me = null;
            this.qrDataUrl = null;
            this.emitSession();
            try {
              await rm(authDir, { recursive: true, force: true });
            } catch {
              // ignore
            }
          } else {
            this.status = "close";
            this.emitSession();
            setTimeout(() => {
              void this.connect();
            }, 2000);
          }
        }
      }

      if (events["messaging-history.set"]) {
        const hist = events["messaging-history.set"];
        this.store.upsertChats(hist.chats);
        this.store.upsertContacts(hist.contacts);
        this.store.upsertMessages(hist.messages);
        this.emitChats();
        this.emitContacts();
        this.emitSession();
      }

      if (events["chats.upsert"]) {
        this.store.upsertChats(events["chats.upsert"]);
        this.emitChats();
      }
      if (events["chats.update"]) {
        this.store.updateChats(events["chats.update"]);
        this.emitChats();
      }
      if (events["chats.delete"]) {
        this.store.deleteChats(events["chats.delete"]);
        this.emitChats();
      }

      if (events["contacts.upsert"]) {
        this.store.upsertContacts(events["contacts.upsert"]);
        this.emitContacts();
      }
      if (events["contacts.update"]) {
        this.store.updateContacts(events["contacts.update"]);
        this.emitContacts();
      }

      if (events["messages.upsert"]) {
        const views = this.store.upsertMessages(events["messages.upsert"].messages);
        this.emitChats();
        for (const view of views) {
          this.emit({ type: "message", payload: view });
        }
      }
      if (events["messages.update"]) {
        this.store.updateMessages(events["messages.update"]);
      }
    });
  }

  async sendText(chatId: string, text: string): Promise<MessageView | null> {
    if (!this.sock || this.status !== "open") {
      throw new Error("WhatsApp session is not connected");
    }
    const trimmed = text.trim();
    if (!trimmed) throw new Error("Message text is empty");
    const sent = await this.sock.sendMessage(chatId, { text: trimmed });
    if (!sent) return null;
    const views = this.store.upsertMessages([sent]);
    this.emitChats();
    const view = views[0] ?? null;
    if (view) this.emit({ type: "message", payload: view });
    return view;
  }

  async sendImage(
    chatId: string,
    buffer: Buffer,
    mimeType: string,
    caption?: string,
  ): Promise<MessageView | null> {
    if (!this.sock || this.status !== "open") {
      throw new Error("WhatsApp session is not connected");
    }
    const sent = await this.sock.sendMessage(chatId, {
      image: buffer,
      mimetype: mimeType || "image/jpeg",
      caption: caption?.trim() || undefined,
    });
    if (!sent) return null;
    const views = this.store.upsertMessages([sent]);
    this.emitChats();
    const view = views[0] ?? null;
    if (view) this.emit({ type: "message", payload: view });
    return view;
  }

  async markRead(chatId: string, messageIds: string[]): Promise<void> {
    if (!this.sock || this.status !== "open") return;
    const keys = messageIds.map((id) => ({
      remoteJid: chatId,
      id,
      fromMe: false,
    }));
    await this.sock.readMessages(keys);
    this.store.updateChats([{ id: chatId, unreadCount: 0 }]);
    this.emitChats();
  }

  async downloadMedia(
    chatId: string,
    messageId: string,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    const msg = this.store.getRawMessage(chatId, messageId);
    if (!msg || !this.sock) return null;
    const mime =
      msg.message?.imageMessage?.mimetype ??
      msg.message?.videoMessage?.mimetype ??
      msg.message?.documentMessage?.mimetype ??
      "application/octet-stream";
    const buffer = await downloadMediaMessage(
      msg,
      "buffer",
      {},
      {
        logger: this.logger,
        reuploadRequest: this.sock.updateMediaMessage,
      },
    );
    return { buffer: buffer as Buffer, mime };
  }

  async logout(): Promise<void> {
    try {
      if (this.sock) await this.sock.logout();
    } catch {
      // ignore
    }
    this.sock = null;
    this.status = "logged_out";
    this.me = null;
    this.qrDataUrl = null;
    const authDir = path.join(this.dataDir, "auth");
    try {
      await rm(authDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    this.emitSession();
  }
}
