import { preloadCode } from "$app/navigation";
import { whenIdle } from "$lib/whenIdle";

const ROUTE_CODE_IDLE_TIMEOUT_MS = 200;

const preloadedRoutes = new Set<string>();

interface RouteCodePreload {
  readonly route: string;
  readonly href: string;
}

export const preloadRouteCode = ({ route, href }: RouteCodePreload) => {
  if (preloadedRoutes.has(route)) return;

  return whenIdle(() => {
    if (preloadedRoutes.has(route)) return;

    preloadedRoutes.add(route);
    void preloadCode(href).catch(() => preloadedRoutes.delete(route));
  }, ROUTE_CODE_IDLE_TIMEOUT_MS);
};
