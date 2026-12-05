# whatsapp-pwa

Personal WhatsApp companion built with [`@involvex/magic-pwa`](https://www.npmjs.com/package/@involvex/magic-pwa) and [`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys).

One **local Baileys gateway** holds a linked-device session (like WhatsApp Web). The shared React UI runs as a web PWA, Electron app, Chrome side panel, and Expo Android WebView — all as clients of that gateway.

This is a consumer client: QR link, chats, contacts, text/image send. No WhatsApp Business API. Voice/video calls, Status, Channels, and Communities are out of scope for this pass.

## Layout

```text
apps/
  gateway/   # HTTP + WebSocket over Baileys
  web/       # Vite + vite-plugin-pwa
  desktop/   # electron-vite + electron-builder
  browser/   # Chrome MV3 extension (side panel)
  mobile/    # Expo Android WebView shell
packages/
  session/   # WhatsAppSession + file store
  ui/        # Shared chat UI
.data/       # Session auth, message store, LAN token (gitignored)
```

## Quick start

```bash
bun install
bun run gateway          # terminal 1 — scan QR when shown in the UI
bun run dev:web          # terminal 2 — http://localhost:5173
```

`bun run dev` / `dev:web` also start the gateway automatically when port `8787` is free.

In Vite dev, the UI talks to the gateway through a same-origin proxy at `/gateway` (see `apps/web/vite.config.ts`). Electron / Chrome / production builds use `http://127.0.0.1:8787` (or a LAN URL you set in Settings).

### Pair

1. Open the UI.
2. On your phone: WhatsApp → Linked devices → Link a device.
3. Scan the QR shown in the app.

Session files stay under `.data/` so you do not re-scan on every restart.

### Phone / Android on LAN

The phone cannot call `127.0.0.1` on your PC.

```bash
bun run gateway:lan      # binds 0.0.0.0, prints a bearer token
bun run dev:web          # Vite on LAN (:5173)
```

In the app **Settings**, set:

- Gateway URL → `http://<your-pc-lan-ip>:8787`
- LAN token → value from the terminal (also `.data/gateway-token`)

Android URL mode loads the Vite URL; cleartext HTTP is already allowed in Expo.

**Do not** auto-run `adb install` — after `bun run build:android`, install the printed APK yourself.

## Scripts

```bash
bun run gateway / gateway:lan
bun run dev / dev:web
bun run build / build:web / build:electron / build:portable / build:chrome / build:android
bun run doctor
```

## Targets

| Target   | Notes                                      |
| -------- | ------------------------------------------ |
| Web      | PWA via `vite-plugin-pwa`                  |
| Electron | Window only; talks to local gateway        |
| Chrome   | Side panel; host permission for `:8787`    |
| Android  | WebView of the PWA (`url` mode by default) |

Edit [`magic-pwa.config.ts`](magic-pwa.config.ts) to toggle targets and Android load mode.

## Gateway API (local)

- `GET /health`, `GET /session`, `GET /chats`, `GET /contacts?q=`
- `GET /chats/:id/messages`, `GET /media/:chatId/:messageId`
- `POST /messages/text`, `POST /messages/image`, `POST /chats/read`, `POST /logout`
- `WS /events` — session / chats / contacts / message updates

Loopback needs no token. `--lan` requires `Authorization: Bearer <token>` (or `?token=`).

## Limits

- Unofficial WhatsApp protocol (Baileys) — use at your own risk; respect WhatsApp ToS.
- One gateway / one linked session per machine in this design.
- Auth keys and chat data in `.data/` are sensitive — never commit them.
