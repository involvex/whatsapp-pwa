import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatSummary, MessageView } from "../lib/whatsapp-types";

function formatTime(ts: number): string {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

type Props = {
  chat: ChatSummary | null;
  messages: MessageView[];
  mediaUrl: (chatId: string, messageId: string) => string;
  onBack?: () => void;
  onSendText: (text: string) => Promise<void>;
  onSendImage: (file: File, caption?: string) => Promise<void>;
};

export default function MessageThread({
  chat,
  messages,
  mediaUrl,
  onBack,
  onSendText,
  onSendImage,
}: Props) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, chat?.id]);

  if (!chat) {
    return (
      <div className="thread empty-thread">
        <p>Select a chat to start messaging</p>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onSendText(text);
      setDraft("");
    } finally {
      setSending(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file || sending) return;
    setSending(true);
    try {
      await onSendImage(file, draft.trim() || undefined);
      setDraft("");
    } finally {
      setSending(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="thread">
      <header className="thread-header">
        {onBack ? (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
            ←
          </button>
        ) : null}
        <span className="avatar sm" aria-hidden>
          {(chat.name || "?").slice(0, 1).toUpperCase()}
        </span>
        <div className="thread-title">
          <strong>{chat.name}</strong>
          <span className="muted">{chat.isGroup ? "Group" : "Chat"}</span>
        </div>
      </header>

      <div className="thread-messages" role="log" aria-live="polite">
        {messages.map((msg) => (
          <div key={msg.id} className={msg.fromMe ? "bubble me" : "bubble them"}>
            {!msg.fromMe && msg.pushName ? (
              <div className="bubble-name">{msg.pushName}</div>
            ) : null}
            {msg.type === "image" && msg.hasMedia ? (
              <img
                className="bubble-image"
                src={mediaUrl(msg.chatId, msg.id)}
                alt={msg.text || "Image"}
                loading="lazy"
              />
            ) : null}
            {msg.text ? <p>{msg.text}</p> : null}
            <time dateTime={new Date(msg.timestamp).toISOString()}>
              {formatTime(msg.timestamp)}
            </time>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form className="composer" onSubmit={(e) => void submit(e)}>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          id="image-attach"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <label htmlFor="image-attach" className="icon-btn" title="Attach image">
          📎
        </label>
        <input
          type="text"
          placeholder="Type a message"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={sending}
          aria-label="Message"
        />
        <button type="submit" disabled={sending || !draft.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
