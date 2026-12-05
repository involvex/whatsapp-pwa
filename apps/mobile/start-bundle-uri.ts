export const BUNDLE_FILE_URI = "file:///android_asset/web-dist/index.html";

export type BundleServerHandle = {
  uri: string;
  stop: () => Promise<void>;
};

/**
 * Bundle-mode URI for the WebView.
 * Optional loopback HTTP server enables SPA history routes; falls back to file://.
 * Requires `@dr.pogodin/react-native-static-server` + `@dr.pogodin/react-native-fs`
 * (scaffolded only when `android.staticServer` is true). Windows hosts cannot
 * reliably build that native module for Android — keep staticServer false there.
 */
export async function startBundleUri(staticServer: boolean): Promise<BundleServerHandle> {
  if (!staticServer) {
    return { uri: BUNDLE_FILE_URI, stop: async () => undefined };
  }

  try {
    // Optional native deps — only present when staticServer was enabled at scaffold/config time.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const StaticServer = require("@dr.pogodin/react-native-static-server").default as new (
      opts: Record<string, unknown>,
    ) => {
      start: () => Promise<string>;
      stop: () => Promise<void>;
    };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require("@dr.pogodin/react-native-fs") as {
      DocumentDirectoryPath: string;
      exists: (path: string) => Promise<boolean>;
      mkdir: (path: string) => Promise<void>;
      unlink: (path: string) => Promise<void>;
      copyFileAssets: (assetPath: string, destPath: string) => Promise<void>;
    };

    const webroot = `${fs.DocumentDirectoryPath}/web-dist`;
    const indexPath = `${webroot}/index.html`;
    if (!(await fs.exists(indexPath))) {
      if (await fs.exists(webroot)) {
        await fs.unlink(webroot);
      }
      await fs.mkdir(webroot);
      await fs.copyFileAssets("web-dist", webroot);
    }

    const server = new StaticServer({
      fileDir: webroot,
      hostname: "127.0.0.1",
      // SPA: unknown paths fall back to index.html
      extraConfig: `
        server.error-handler-404 = "/index.html"
      `,
    });

    const origin = await server.start();
    const base = origin.replace(/\/$/, "");
    return {
      uri: `${base}/`,
      stop: async () => {
        try {
          await server.stop();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return { uri: BUNDLE_FILE_URI, stop: async () => undefined };
  }
}
