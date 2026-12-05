import { useMemo, useState } from "react";
import type { ContactSummary } from "../lib/whatsapp-types";

type Props = {
  contacts: ContactSummary[];
  onOpen: (id: string) => void;
  onClose: () => void;
};

export default function ContactsPanel({ contacts, onOpen, onClose }: Props) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(needle) ||
        c.id.toLowerCase().includes(needle) ||
        (c.notify?.toLowerCase().includes(needle) ?? false),
    );
  }, [contacts, q]);

  return (
    <div className="contacts-panel">
      <header className="panel-header">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ←
        </button>
        <h2>Contacts</h2>
      </header>
      <div className="chat-list-search">
        <input
          type="search"
          placeholder="Search contacts"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search contacts"
        />
      </div>
      <ul className="chat-list-items">
        {filtered.map((c) => (
          <li key={c.id}>
            <button type="button" className="chat-row" onClick={() => onOpen(c.id)}>
              <span className="avatar" aria-hidden>
                {(c.name || "?").slice(0, 1).toUpperCase()}
              </span>
              <span className="chat-meta">
                <span className="chat-name">{c.name}</span>
                <span className="chat-preview muted">{c.id.split("@")[0]}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
