export type DemoRoute = "home" | "samples" | "platform" | "settings";

const ROUTES: DemoRoute[] = ["home", "samples", "platform", "settings"];

export function parseHashRoute(hash = window.location.hash): DemoRoute {
  const raw = hash.replace(/^#\/?/, "").split("?")[0]?.toLowerCase() ?? "";
  if ((ROUTES as string[]).includes(raw)) return raw as DemoRoute;
  return "home";
}

export function setHashRoute(route: DemoRoute): void {
  const next = `#/${route}`;
  if (window.location.hash !== next) {
    window.location.hash = next;
  }
}

export function onHashRoute(listener: (route: DemoRoute) => void): () => void {
  const handler = () => listener(parseHashRoute());
  window.addEventListener("hashchange", handler);
  return () => window.removeEventListener("hashchange", handler);
}
