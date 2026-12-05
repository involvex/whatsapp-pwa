import { defineConfig } from '@involvex/magic-pwa';

export default defineConfig({
  "name": "whatsapp-pwa",
  "slug": "whatsapp-pwa",
  "appId": "com.involvex.whatsapp_pwa",
  "description": "Personal WhatsApp companion (Baileys gateway + Magic-PWA)",
  "author": "involvex",
  "version": "0.1.0",
  "template": "basic",
  "targets": {
    "web": true,
    "electron": true,
    "chrome": true,
    "android": true
  },
  "pwa": {
    "startUrl": "/",
    "display": "standalone",
    "themeColor": "#111b21",
    "backgroundColor": "#0b141a",
    "outDir": "dist/web"
  },
  "electron": {
    "outDir": "dist/electron",
    "windowTitle": "WhatsApp PWA",
    "width": 1200,
    "height": 800,
    "minWidth": 800,
    "minHeight": 600
  },
  "chrome": {
    "outDir": "dist/chrome",
    "manifestVersion": 3,
    "permissions": [
      "storage",
      "sidePanel"
    ],
    "hostPermissions": [
      "http://127.0.0.1:8787/*",
      "http://localhost:8787/*"
    ]
  },
  "android": {
    "outDir": "dist/android",
    "packageName": "com.involvex.whatsapp_pwa",
    "mode": "url",
    "url": "http://localhost:5173",
    "statusBarStyle": "light",
    "enableHaptics": true,
    "staticServer": false
  }
});
