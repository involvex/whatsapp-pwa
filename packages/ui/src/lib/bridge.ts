import { isExpoAndroid } from "./platform";

export type ExpoBridgeMessage =
  | { type: "READY"; payload?: { userAgent?: string } }
  | { type: "HAPTIC"; payload?: "light" | "medium" | "heavy" | "success" }
  | { type: "OPEN_EXTERNAL"; payload?: { url?: string } }
  | { type: "TOAST"; payload?: { message?: string } };

export function postToExpo(type: ExpoBridgeMessage["type"], payload?: unknown): void {
  if (!isExpoAndroid()) return;
  window.ReactNativeWebView!.postMessage(JSON.stringify({ type, payload }));
}

export function onExpoEvent(
  eventName: string,
  handler: (data: unknown) => void,
): () => void {
  const listener = (e: Event) => {
    const custom = e as CustomEvent<{ event?: string; data?: unknown }>;
    if (custom.detail?.event === eventName) {
      handler(custom.detail.data);
    }
  };

  window.addEventListener("magic-pwa:native", listener);
  return () => window.removeEventListener("magic-pwa:native", listener);
}

export function signalExpoReady(): void {
  postToExpo("READY", { userAgent: navigator.userAgent });
}
