import { Platform } from "react-native";
import Constants from "expo-constants";

/**
 * Map localhost / 127.0.0.1 to something the Android runtime can reach.
 * Priority for loopback configs:
 * 1. `dev-host.json` written by `magic-pwa dev android` (LAN IP)
 * 2. Emulator → 10.0.2.2 (host loopback)
 * 3. Physical device / Expo Go → LAN IP from Expo's packager hostUri
 */
export function resolvePwaUrl(
  configured: string | null | undefined,
  detectedHostUrl?: string | null,
): string | null {
  if (!configured) return null;

  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    return configured;
  }

  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (!loopback || Platform.OS !== "android") {
    return configured;
  }

  if (detectedHostUrl) {
    try {
      const detected = new URL(detectedHostUrl);
      if (
        detected.hostname &&
        detected.hostname !== "localhost" &&
        detected.hostname !== "127.0.0.1"
      ) {
        url.hostname = detected.hostname;
        if (detected.port) url.port = detected.port;
        return url.toString();
      }
    } catch {
      // fall through to emulator / Expo hostUri
    }
  }

  const isDevice = Constants.isDevice !== false;
  if (!isDevice) {
    url.hostname = "10.0.2.2";
    return url.toString();
  }

  const hostUri =
    Constants.expoConfig?.hostUri ??
    // Expo Go / legacy manifests
    (Constants as { manifest?: { debuggerHost?: string } }).manifest?.debuggerHost ??
    null;

  if (hostUri) {
    const lanHost = hostUri.split(":")[0]?.trim();
    if (lanHost && lanHost !== "localhost" && lanHost !== "127.0.0.1") {
      url.hostname = lanHost;
      return url.toString();
    }
  }

  return configured;
}

export function urlModeHelp(
  configured: string | null | undefined,
  resolved: string | null,
): string {
  const cfg = configured ?? "(no url)";
  const lines = [
    `Configured: ${cfg}`,
    resolved && resolved !== cfg ? `Resolved: ${resolved}` : null,
    "1. Keep bun run dev:web running (listens on all interfaces).",
    "2. bun run dev:android writes the PC LAN IP into apps/mobile/dev-host.json.",
    "3. Emulator: localhost is rewritten to 10.0.2.2 when no LAN host is set.",
    "4. Or set android.url to http://<your-lan-ip>:5173 in magic-pwa.config.ts.",
  ];
  return lines.filter(Boolean).join("\n");
}
