import type { SessionSnapshot } from "../lib/whatsapp-types";

type Props = {
  session: SessionSnapshot | null;
  gatewayUrl: string;
};

export default function PairingScreen({ session, gatewayUrl }: Props) {
  const status = session?.status ?? "connecting";

  return (
    <div className="pairing">
      <div className="pairing-card">
        <h1>Link WhatsApp</h1>
        <p className="lede">
          Open WhatsApp on your phone → Linked devices → Link a device, then scan this code.
        </p>
        {session?.qrDataUrl ? (
          <img
            className="qr"
            src={session.qrDataUrl}
            alt="WhatsApp QR code"
            width={280}
            height={280}
          />
        ) : (
          <div className="qr-placeholder">
            {status === "connecting" || status === "close"
              ? "Waiting for QR…"
              : status === "logged_out"
                ? "Logged out — reconnecting…"
                : `Status: ${status}`}
          </div>
        )}
        <p className="muted small">Gateway: {gatewayUrl}</p>
      </div>
    </div>
  );
}
