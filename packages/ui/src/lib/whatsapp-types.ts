export type SessionStatus =
  | "idle"
  | "connecting"
  | "qr"
  | "open"
  | "close"
  | "logged_out";

export type ChatSummary = {
  id: string;
  name: string;
  unreadCount: number;
  lastMessagePreview: string;
  lastMessageAt: number | null;
  archived: boolean;
  isGroup: boolean;
};

export type ContactSummary = {
  id: string;
  name: string;
  notify?: string;
};

export type MessageView = {
  id: string;
  chatId: string;
  fromMe: boolean;
  timestamp: number;
  type: "text" | "image" | "other";
  text: string;
  hasMedia: boolean;
  mediaMime?: string;
  pushName?: string;
  status?: string;
};

export type SessionSnapshot = {
  status: SessionStatus;
  qrDataUrl: string | null;
  me: { id: string; name?: string } | null;
  chatCount: number;
  contactCount: number;
};

export type SessionEvent =
  | { type: "session"; payload: SessionSnapshot }
  | { type: "chats"; payload: ChatSummary[] }
  | { type: "contacts"; payload: ContactSummary[] }
  | { type: "messages"; payload: { chatId: string; messages: MessageView[] } }
  | { type: "message"; payload: MessageView }
  | { type: "error"; payload: { message: string } };
