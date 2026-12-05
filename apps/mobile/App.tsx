import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import config from "./magic.config.json";
import detectedHost from "./dev-host.json";
import { androidUsesBundledWeb } from "./load-mode";
import { resolvePwaUrl, urlModeHelp } from "./resolve-pwa-url";
import { BUNDLE_FILE_URI, startBundleUri } from "./start-bundle-uri";

type BridgeMessage =
  | { type: "READY"; payload?: { userAgent?: string } }
  | { type: "HAPTIC"; payload?: "light" | "medium" | "heavy" | "success" }
  | { type: "OPEN_EXTERNAL"; payload?: { url?: string } }
  | { type: "TOAST"; payload?: { message?: string } };

type MagicConfig = typeof config & { staticServer?: boolean };
type DevHostConfig = { url?: string | null };

const magicConfig = config as MagicConfig;
const detectedHostUrl = (detectedHost as DevHostConfig).url ?? null;
const useBundledWeb = androidUsesBundledWeb(__DEV__, magicConfig.mode as "url" | "bundle");

function parseBridgeMessage(raw: string): BridgeMessage | null {
  try {
    const parsed = JSON.parse(raw) as BridgeMessage;
    if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const webViewRef = useRef<WebView>(null);
  const stopServerRef = useRef<(() => Promise<void>) | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [booting, setBooting] = useState(useBundledWeb);
  const [sourceUri, setSourceUri] = useState<string | null>(
    useBundledWeb ? null : resolvePwaUrl(magicConfig.url ?? null, detectedHostUrl),
  );

  const configuredUrl = !useBundledWeb ? (magicConfig.url ?? null) : null;

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      if (!useBundledWeb) {
        setSourceUri(resolvePwaUrl(configuredUrl, detectedHostUrl));
        setBooting(false);
        return;
      }

      setBooting(true);
      const handle = await startBundleUri(Boolean(magicConfig.staticServer));
      if (cancelled) {
        await handle.stop();
        return;
      }
      stopServerRef.current = handle.stop;
      setSourceUri(handle.uri);
      setBooting(false);
    };

    void boot();

    return () => {
      cancelled = true;
      const stop = stopServerRef.current;
      stopServerRef.current = null;
      if (stop) void stop();
    };
  }, [configuredUrl]);

  const sendToPwa = useCallback((event: string, data?: unknown) => {
    const jsPayload = JSON.stringify({ event, data });
    webViewRef.current?.injectJavaScript(`
      window.dispatchEvent(new CustomEvent('magic-pwa:native', { detail: ${jsPayload} }));
      true;
    `);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;

    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (hasError) {
        setHasError(false);
        webViewRef.current?.reload();
        return true;
      }
      if (canGoBack) {
        webViewRef.current?.goBack();
        return true;
      }
      sendToPwa("back-pressed");
      return false;
    });

    return () => sub.remove();
  }, [canGoBack, hasError, sendToPwa]);

  const handleHaptic = async (
    style: "light" | "medium" | "heavy" | "success" = "light",
  ) => {
    if (!magicConfig.enableHaptics) return;
    try {
      if (style === "success") {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        return;
      }
      const impactMap = {
        light: Haptics.ImpactFeedbackStyle.Light,
        medium: Haptics.ImpactFeedbackStyle.Medium,
        heavy: Haptics.ImpactFeedbackStyle.Heavy,
      } as const;
      await Haptics.impactAsync(impactMap[style]);
    } catch {
      // ignore
    }
  };

  const handleMessage = async (event: WebViewMessageEvent) => {
    const msg = parseBridgeMessage(event.nativeEvent.data);
    if (!msg) return;

    switch (msg.type) {
      case "READY":
        sendToPwa("bridge-ready", {
          platform: "expo-android",
          appId: magicConfig.appId,
          version: magicConfig.version,
          serve: sourceUri?.startsWith("http") ? "loopback" : "file",
        });
        break;
      case "HAPTIC":
        await handleHaptic(msg.payload);
        break;
      case "OPEN_EXTERNAL": {
        const url = msg.payload?.url;
        if (url && /^https?:\/\//i.test(url)) {
          await Linking.openURL(url);
        }
        break;
      }
      case "TOAST":
        if (msg.payload?.message) {
          Alert.alert(magicConfig.name, msg.payload.message);
        }
        break;
    }
  };

  const retry = () => {
    setHasError(false);
    if (!useBundledWeb) {
      setSourceUri(resolvePwaUrl(configuredUrl, detectedHostUrl));
      webViewRef.current?.reload();
      return;
    }
    setBooting(true);
    void (async () => {
      if (stopServerRef.current) {
        await stopServerRef.current();
        stopServerRef.current = null;
      }
      const handle = await startBundleUri(Boolean(magicConfig.staticServer));
      stopServerRef.current = handle.stop;
      setSourceUri(handle.uri);
      setBooting(false);
    })();
  };

  const showFallback = !booting && (hasError || !sourceUri);

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.container, { backgroundColor: magicConfig.backgroundColor }]}
      >
        <StatusBar style={magicConfig.statusBarStyle as "auto" | "light" | "dark"} />

        {booting ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" />
            <Text style={styles.bootText}>
              {magicConfig.staticServer ? "Starting local PWA server…" : "Loading bundle…"}
            </Text>
          </View>
        ) : null}

        {showFallback ? (
          <View style={styles.fallback}>
            <Text style={styles.fallbackTitle}>
              {useBundledWeb ? "Bundle not ready" : "Connection failed"}
            </Text>
            <Text style={styles.fallbackText}>
              {useBundledWeb
                ? [
                    "Run magic-pwa build android --release (or mode: bundle), then open the installed APK.",
                    magicConfig.staticServer
                      ? "staticServer is on — needs macOS/Linux host builds; falls back to file:// if the native server fails."
                      : `Fallback URI: ${BUNDLE_FILE_URI}`,
                  ].join("\n")
                : urlModeHelp(configuredUrl, sourceUri)}
            </Text>
            <TouchableOpacity style={styles.button} onPress={retry}>
              <Text style={styles.buttonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {!booting && sourceUri && !hasError ? (
          <WebView
            ref={webViewRef}
            source={{ uri: sourceUri }}
            style={[styles.webview, { backgroundColor: magicConfig.backgroundColor }]}
            javaScriptEnabled
            domStorageEnabled
            originWhitelist={["*"]}
            allowFileAccess
            allowFileAccessFromFileURLs
            allowUniversalAccessFromFileURLs
            allowingReadAccessToURL="file:///android_asset/web-dist"
            onNavigationStateChange={(navState) => setCanGoBack(navState.canGoBack)}
            onMessage={handleMessage}
            onError={() => setHasError(true)}
            onHttpError={(syntheticEvent) => {
              if (syntheticEvent.nativeEvent.statusCode >= 500) setHasError(true);
            }}
            startInLoadingState
            renderLoading={() => (
              <View
                style={[styles.loading, { backgroundColor: magicConfig.backgroundColor }]}
              >
                <ActivityIndicator size="large" />
              </View>
            )}
          />
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  webview: { flex: 1 },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  bootText: { color: "#cbd5e1", fontSize: 13 },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  fallbackTitle: { fontSize: 18, fontWeight: "600", color: "#ffffff" },
  fallbackText: { fontSize: 13, color: "#cbd5e1", textAlign: "left", lineHeight: 20 },
  button: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#38bdf8",
  },
  buttonText: { fontWeight: "600", color: "#0f172a" },
});
