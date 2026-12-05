import { useEffect, useState } from "react";
import { detectPlatform, isElectron, isExpoAndroid } from "../lib/platform";
import { onExpoEvent, postToExpo, signalExpoReady } from "../lib/bridge";

export default function PlatformPanel() {
  const platform = detectPlatform();
  const [version, setVersion] = useState<string>("—");
  const [nativeNote, setNativeNote] = useState<string>("");

  useEffect(() => {
    if (isElectron() && window.magicDesktop) {
      void window.magicDesktop.getAppVersion().then(setVersion);
    }
    if (isExpoAndroid()) {
      signalExpoReady();
      return onExpoEvent("bridge-ready", (data) => {
        setNativeNote(JSON.stringify(data));
      });
    }
  }, []);

  return (
    <section className="panel">
      <h2>Bridge</h2>
      <p>
        Running as <strong>{platform}</strong>
        {isElectron() ? ` · v${version}` : null}
      </p>
      {nativeNote ? <p className="muted">Native: {nativeNote}</p> : null}

      <div className="actions">
        {isElectron() ? (
          <>
            <button type="button" onClick={() => void window.magicDesktop?.minimize()}>
              Minimize
            </button>
            <button
              type="button"
              onClick={() =>
                void window.magicDesktop?.openExternal("https://electron-vite.org")
              }
            >
              Open electron-vite docs
            </button>
          </>
        ) : null}

        {isExpoAndroid() ? (
          <>
            <button type="button" onClick={() => postToExpo("HAPTIC", "light")}>
              Haptic
            </button>
            <button
              type="button"
              onClick={() =>
                postToExpo("OPEN_EXTERNAL", { url: "https://docs.expo.dev" })
              }
            >
              Open Expo docs
            </button>
            <button
              type="button"
              onClick={() => postToExpo("TOAST", { message: "Hello from the PWA" })}
            >
              Native toast
            </button>
          </>
        ) : null}

        {platform === "web" || platform === "chrome" ? (
          <button
            type="button"
            onClick={() => window.open("https://web.dev/progressive-web-apps/", "_blank")}
          >
            PWA docs
          </button>
        ) : null}
      </div>

      <style>{`
        .panel {
          margin-top: 0.5rem;
          padding: 1.25rem;
          border: 1px solid var(--mp-border);
          border-radius: 12px;
          background: var(--mp-surface);
        }
        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
          margin-top: 0.75rem;
        }
        button {
          border: 0;
          border-radius: 8px;
          padding: 0.55rem 0.9rem;
          background: var(--mp-accent);
          color: var(--mp-accent-ink);
          font-weight: 600;
        }
        .muted { color: var(--mp-muted); font-size: 0.9rem; }
      `}</style>
    </section>
  );
}
