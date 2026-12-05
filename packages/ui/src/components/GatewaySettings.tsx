import { useState, type FormEvent } from "react";

type Props = {
  url: string;
  token: string;
  onSave: (url: string, token: string) => void;
  onClose: () => void;
  onLogout: () => void;
  canLogout: boolean;
};

export default function GatewaySettings({
  url,
  token,
  onSave,
  onClose,
  onLogout,
  canLogout,
}: Props) {
  const [nextUrl, setNextUrl] = useState(url);
  const [nextToken, setNextToken] = useState(token);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(nextUrl.trim(), nextToken.trim());
  };

  return (
    <div className="settings-panel">
      <header className="panel-header">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ←
        </button>
        <h2>Settings</h2>
      </header>
      <form className="settings-form" onSubmit={submit}>
        <label>
          Gateway URL
          <input
            type="url"
            value={nextUrl}
            onChange={(e) => setNextUrl(e.target.value)}
            placeholder="http://127.0.0.1:8787"
            required
          />
        </label>
        <label>
          LAN token (optional)
          <input
            type="password"
            value={nextToken}
            onChange={(e) => setNextToken(e.target.value)}
            placeholder="Required when gateway uses --lan"
            autoComplete="off"
          />
        </label>
        <p className="muted small">
          Loopback needs no token. Phone / LAN clients use <code>bun run gateway --lan</code> and
          the token printed to the terminal (also in <code>.data/gateway-token</code>).
        </p>
        <button type="submit">Save &amp; reconnect</button>
      </form>
      {canLogout ? (
        <button type="button" className="danger" onClick={onLogout}>
          Log out WhatsApp
        </button>
      ) : null}
    </div>
  );
}
