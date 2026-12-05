/**
 * Release APKs always embed the web dist so they run without `dev:web`.
 * Debug/dev clients honor `android.mode` (`url` vs `bundle`).
 */
export function androidUsesBundledWeb(isDev: boolean, mode: "url" | "bundle"): boolean {
  return !isDev || mode === "bundle";
}
