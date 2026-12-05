import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Chat, Contact, WAMessage, WAMessageKey } from "@whiskeysockets/baileys";
import type { ChatSummary, ContactSummary, MessageView } from "./types.ts";

const MAX_MESSAGES_PER_CHAT = 200;

function messageKey(key: WAMessageKey): string {
  return `${key.remoteJid ?? ""}:${key.id ?? ""}`;
}

function isGroupJid(jid: string): boolean {
  return jid.endsWith("@g.us");
}

function extractText(msg: WAMessage): string {
  const m = msg.message;
  if (!m) return "";
  if (m.conversation) return m.conversation;
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
  if (m.imageMessage?.caption) return m.imageMessage.caption;
  if (m.videoMessage?.caption) return m.videoMessage.caption;
  if (m.documentMessage?.caption) return m.documentMessage.caption;
  if (m.imageMessage) return "📷 Photo";
  if (m.videoMessage) return "🎬 Video";
  if (m.audioMessage) return "🎵 Audio";
  if (m.stickerMessage) return "Sticker";
  if (m.documentMessage) return m.documentMessage.fileName ?? "Document";
  if (m.contactMessage) return "Contact";
  if (m.locationMessage) return "Location";
  return "";
}

function messageType(msg: WAMessage): MessageView["type"] {
  const m = msg.message;
  if (!m) return "other";
  if (m.conversation || m.extendedTextMessage) return "text";
  if (m.imageMessage) return "image";
  return "other";
}

function toMessageView(msg: WAMessage): MessageView | null {
  const chatId = msg.key.remoteJid;
  const id = msg.key.id;
  if (!chatId || !id) return null;
  const type = messageType(msg);
  const hasMedia = Boolean(
    msg.message?.imageMessage || msg.message?.videoMessage || msg.message?.documentMessage,
  );
  const mediaMime =
    msg.message?.imageMessage?.mimetype ??
    msg.message?.videoMessage?.mimetype ??
    msg.message?.documentMessage?.mimetype ??
    undefined;
  return {
    id,
    chatId,
    fromMe: Boolean(msg.key.fromMe),
    timestamp:
      Number(msg.messageTimestamp ?? 0) * (Number(msg.messageTimestamp ?? 0) > 1e12 ? 1 : 1000),
    type,
    text: extractText(msg),
    hasMedia,
    mediaMime,
    pushName: msg.pushName ?? undefined,
    status: msg.status != null ? String(msg.status) : undefined,
  };
}

type StoreData = {
  chats: Record<string, Chat>;
  contacts: Record<string, Contact>;
  messages: Record<string, WAMessage[]>;
};

export class FileStore {
  readonly dataDir: string;
  private chats = new Map<string, Chat>();
  private contacts = new Map<string, Contact>();
  private messages = new Map<string, WAMessage[]>();
  private rawByKey = new Map<string, WAMessage>();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
  }

  async load(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const file = path.join(this.dataDir, "store.json");
    try {
      const raw = await readFile(file, "utf8");
      const data = JSON.parse(raw) as StoreData;
      for (const [id, chat] of Object.entries(data.chats ?? {})) {
        this.chats.set(id, chat);
      }
      for (const [id, contact] of Object.entries(data.contacts ?? {})) {
        this.contacts.set(id, contact);
      }
      for (const [chatId, list] of Object.entries(data.messages ?? {})) {
        const msgs = Array.isArray(list) ? list : [];
        this.messages.set(chatId, msgs);
        for (const msg of msgs) {
          if (msg.key?.id) this.rawByKey.set(messageKey(msg.key), msg);
        }
      }
    } catch {
      // fresh store
    }
  }

  private schedulePersist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.persist();
    }, 750);
  }

  async persist(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const data: StoreData = {
      chats: Object.fromEntries(this.chats),
      contacts: Object.fromEntries(this.contacts),
      messages: Object.fromEntries(this.messages),
    };
    await writeFile(path.join(this.dataDir, "store.json"), JSON.stringify(data));
  }

  getMessage(key: WAMessageKey): WAMessage | undefined {
    return this.rawByKey.get(messageKey(key));
  }

  upsertMessages(msgs: WAMessage[]): MessageView[] {
    const views: MessageView[] = [];
    for (const msg of msgs) {
      const chatId = msg.key.remoteJid;
      if (!chatId || !msg.key.id) continue;
      this.rawByKey.set(messageKey(msg.key), msg);
      const list = this.messages.get(chatId) ?? [];
      const idx = list.findIndex((m) => m.key.id === msg.key.id);
      if (idx >= 0) list[idx] = msg;
      else list.push(msg);
      list.sort((a, b) => Number(a.messageTimestamp ?? 0) - Number(b.messageTimestamp ?? 0));
      while (list.length > MAX_MESSAGES_PER_CHAT) {
        const removed = list.shift();
        if (removed?.key?.id) this.rawByKey.delete(messageKey(removed.key));
      }
      this.messages.set(chatId, list);
      const view = toMessageView(msg);
      if (view) views.push(view);
      const chat = this.chats.get(chatId) ?? ({ id: chatId } as Chat);
      chat.conversationTimestamp = msg.messageTimestamp as Chat["conversationTimestamp"];
      this.chats.set(chatId, chat);
    }
    this.schedulePersist();
    return views;
  }

  updateMessages(updates: Array<{ key: WAMessageKey; update: Partial<WAMessage> }>): void {
    for (const { key, update } of updates) {
      const existing = this.rawByKey.get(messageKey(key));
      if (!existing) continue;
      const merged = { ...existing, ...update, key: { ...existing.key, ...update.key } };
      this.rawByKey.set(messageKey(key), merged);
      const chatId = key.remoteJid;
      if (!chatId) continue;
      const list = this.messages.get(chatId);
      if (!list) continue;
      const idx = list.findIndex((m) => m.key.id === key.id);
      if (idx >= 0) list[idx] = merged;
    }
    this.schedulePersist();
  }

  upsertChats(chats: Chat[]): void {
    for (const chat of chats) {
      if (!chat.id) continue;
      const existing = this.chats.get(chat.id) ?? ({} as Chat);
      this.chats.set(chat.id, { ...existing, ...chat });
    }
    this.schedulePersist();
  }

  updateChats(updates: Array<Partial<Chat> & { id?: string }>): void {
    for (const update of updates) {
      if (!update.id) continue;
      const existing = this.chats.get(update.id) ?? ({ id: update.id } as Chat);
      this.chats.set(update.id, { ...existing, ...update });
    }
    this.schedulePersist();
  }

  deleteChats(ids: string[]): void {
    for (const id of ids) {
      this.chats.delete(id);
      const list = this.messages.get(id) ?? [];
      for (const msg of list) {
        if (msg.key?.id) this.rawByKey.delete(messageKey(msg.key));
      }
      this.messages.delete(id);
    }
    this.schedulePersist();
  }

  upsertContacts(contacts: Contact[]): void {
    for (const contact of contacts) {
      if (!contact.id) continue;
      const existing = this.contacts.get(contact.id) ?? ({} as Contact);
      this.contacts.set(contact.id, { ...existing, ...contact });
    }
    this.schedulePersist();
  }

  updateContacts(updates: Array<Partial<Contact> & { id?: string }>): void {
    for (const update of updates) {
      if (!update.id) continue;
      const existing = this.contacts.get(update.id) ?? ({ id: update.id } as Contact);
      this.contacts.set(update.id, { ...existing, ...update });
    }
    this.schedulePersist();
  }

  listChats(): ChatSummary[] {
    const summaries: ChatSummary[] = [];
    for (const chat of this.chats.values()) {
      if (!chat.id || chat.id === "status@broadcast") continue;
      const msgs = this.messages.get(chat.id) ?? [];
      const last = msgs[msgs.length - 1];
      const contact = this.contacts.get(chat.id);
      const name =
        chat.name || contact?.name || contact?.notify || chat.id.split("@")[0] || chat.id;
      const lastTs = last
        ? Number(last.messageTimestamp ?? 0) *
          (Number(last.messageTimestamp ?? 0) > 1e12 ? 1 : 1000)
        : chat.conversationTimestamp
          ? Number(chat.conversationTimestamp) * 1000
          : null;
      summaries.push({
        id: chat.id,
        name,
        unreadCount: chat.unreadCount ?? 0,
        lastMessagePreview: last ? extractText(last) : "",
        lastMessageAt: lastTs,
        archived: Boolean(chat.archived),
        isGroup: isGroupJid(chat.id),
      });
    }
    summaries.sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0));
    return summaries;
  }

  listContacts(query = ""): ContactSummary[] {
    const q = query.trim().toLowerCase();
    const out: ContactSummary[] = [];
    for (const contact of this.contacts.values()) {
      if (!contact.id || contact.id.endsWith("@g.us") || contact.id === "status@broadcast")
        continue;
      const name = contact.name || contact.notify || contact.id.split("@")[0] || contact.id;
      if (q && !name.toLowerCase().includes(q) && !contact.id.toLowerCase().includes(q)) continue;
      out.push({ id: contact.id, name, notify: contact.notify });
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
  }

  getMessages(chatId: string, limit = 80): MessageView[] {
    const list = this.messages.get(chatId) ?? [];
    return list
      .slice(-limit)
      .map(toMessageView)
      .filter((m): m is MessageView => m != null);
  }

  chatCount(): number {
    return this.chats.size;
  }

  contactCount(): number {
    return this.contacts.size;
  }

  getRawMessage(chatId: string, messageId: string): WAMessage | undefined {
    return this.rawByKey.get(`${chatId}:${messageId}`);
  }
}
