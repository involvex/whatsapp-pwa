import type { ChatSummary } from "../lib/whatsapp-types";

function formatTime(ts: number | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

type Props = {
  chats: ChatSummary[];
  activeId: string | null;
  filter: string;
  onSelect: (id: string) => void;
  onFilter: (value: string) => void;
};

export default function ChatList({ chats, activeId, filter, onSelect, onFilter }: Props) {
  const q = filter.trim().toLowerCase();
  const visible = q
    ? chats.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.lastMessagePreview.toLowerCase().includes(q),
      )
    : chats;

  return (
    <div className="chat-list">
      <div className="chat-list-search">
        <input
          type="search"
          placeholder="Search chats"
          value={filter}
          onChange={(e) => onFilter(e.target.value)}
          aria-label="Search chats"
        />
      </div>
      <ul className="chat-list-items" role="listbox" aria-label="Chats">
        {visible.length === 0 ? (
          <li className="chat-list-empty">No chats yet</li>
        ) : (
          visible.map((chat) => (
            <li key={chat.id}>
              <button
                type="button"
                className={chat.id === activeId ? "chat-row active" : "chat-row"}
                onClick={() => onSelect(chat.id)}
                role="option"
                aria-selected={chat.id === activeId}
              >
                <span className="avatar" aria-hidden>
                  {(chat.name || "?").slice(0, 1).toUpperCase()}
                </span>
                <span className="chat-meta">
                  <span className="chat-top">
                    <span className="chat-name">{chat.name}</span>
                    <span className="chat-time">{formatTime(chat.lastMessageAt)}</span>
                  </span>
                  <span className="chat-bottom">
                    <span className="chat-preview">{chat.lastMessagePreview || " "}</span>
                    {chat.unreadCount > 0 ? (
                      <span className="unread">{chat.unreadCount}</span>
                    ) : null}
                  </span>
                </span>
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
