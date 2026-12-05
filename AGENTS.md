# AGENTS.md

## Commands

```bash
bun install
bun run gateway              # Baileys companion on 127.0.0.1:8787
bun run gateway:lan          # bind LAN + print bearer token
bun run dev:web              # gateway (if free) + Vite PWA :5173
bun run dev                  # gateway (if free) + Electron
bun run build / build:web / build:electron / build:chrome / build:android
bun run doctor
bun run check                # when Bun tooling scripts exist
```

Do not run `adb install` / device launch — print the APK path only.

## Layout

```text
apps/
  gateway/   # HTTP + WebSocket API over Baileys session
  web/       # Vite + vite-plugin-pwa
  desktop/   # electron-vite (window only; no embedded Baileys)
  browser/   # Chrome MV3 side panel
  mobile/    # Expo Android WebView (url mode)
packages/
  session/   # WhatsAppSession + .data file store
  ui/        # Shared React chat UI
scripts/
  dev-web.ts / dev-desktop.ts / ensure-gateway.ts
.data/       # auth + store + gateway-token (gitignored)
```

## Conventions

- Prefer Bun for CLI scripts; Node for electron-vite / Expo.
- `vite-plugin-pwa` only on web (`apps/web/vite.config.ts`).
- Electron layout stays `apps/desktop/src/{main,preload}` + shared renderer from `packages/ui`.
- One Baileys socket per machine; second process attaches if `:8787` is taken.
- Personal / consumer client only — no Business API, broadcasts, or bulk send.

## Gotchas

- Baileys and whatsapp-web.js need Node; they cannot run in the browser, extension, or Expo WebView.
- Phone / Android URL mode cannot reach PC loopback — use `bun run gateway:lan` and paste the token in Settings.
- Baileys 7 has no built-in store; history lives under `.data/session/store`.
- Auth keys and message bodies must never be logged or committed.
- Voice/video calls, Status, Channels, Communities are out of scope for this pass.

## Current work

WhatsApp companion client: local Baileys gateway + Magic-PWA UI across web / Electron / Chrome / Android.

## Learned preferences

- User runs ADB install / device launch themselves.
- Prefer `link:@involvex/magic-pwa` over `file:` for local CLI linking.

## Learned workspace facts

- Default gateway port `8787`; Vite web on `5173`.
- Vite proxies `/gateway` → `127.0.0.1:8787` (HTTP + WS) for same-origin browser access.
- Chrome needs `host_permissions` for `http://127.0.0.1:8787/*` (from `magic-pwa.config.ts`).
- Android `mode: "url"` loads the LAN Vite server; cleartext traffic already enabled.
- Pin `react` / `react-dom` to the same version (root `overrides`) — mismatch blanks the UI.
