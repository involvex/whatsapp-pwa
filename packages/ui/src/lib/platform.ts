export type RuntimePlatform = "electron" | "expo-android" | "chrome" | "web";

declare global {
  interface Window {
    magicDesktop?: {
      getAppVersion: () => Promise<string>;
      minimize: () => Promise<void>;
      openExternal: (url: string) => Promise<boolean>;
      getGatewayOrigin?: () => Promise<string>;
    };
    ReactNativeWebView?: {
      postMessage: (message: string) => void;
    };
    chrome?: {
      runtime?: {
        id?: string;
      };
    };
  }
}

export function detectPlatform(): RuntimePlatform {
  if (typeof window === "undefined") return "web";
  if (window.magicDesktop) return "electron";
  if (window.ReactNativeWebView) return "expo-android";
  if (window.chrome?.runtime?.id) return "chrome";
  return "web";
}

export function isElectron(): boolean {
  return detectPlatform() === "electron";
}

export function isExpoAndroid(): boolean {
  return detectPlatform() === "expo-android";
}

export function isChromeExtension(): boolean {
  return detectPlatform() === "chrome";
}
