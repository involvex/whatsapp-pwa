export type ThemeMode = "dark" | "light";

const STORAGE_KEY = "magic-pwa-theme";
const DEFAULT_THEME = "dark" as ThemeMode;

export function getStoredTheme(): ThemeMode | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === "dark" || value === "light") return value;
  } catch {
    // ignore
  }
  return null;
}

export function resolveTheme(fallback: ThemeMode = DEFAULT_THEME): ThemeMode {
  return getStoredTheme() ?? fallback;
}

export function applyTheme(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", theme === "light" ? "#f8fafc" : "#0f172a");
  }
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

/** Call once from main before mounting the UI. */
export function initTheme(fallback: ThemeMode = DEFAULT_THEME): ThemeMode {
  const theme = resolveTheme(fallback);
  applyTheme(theme);
  return theme;
}

export function toggleTheme(): ThemeMode {
  const next: ThemeMode = resolveTheme() === "dark" ? "light" : "dark";
  applyTheme(next);
  return next;
}
