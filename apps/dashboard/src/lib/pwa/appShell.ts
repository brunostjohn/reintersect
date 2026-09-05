import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

export const registerAppShell = (manifest: Parameters<typeof precacheAndRoute>[0]) => {
  registerRoute(
    new NavigationRoute(async (options) => {
      try {
        return await fetch(options.request, { cache: "no-store" });
      } catch {
        return createHandlerBoundToURL("/")(options);
      }
    }),
  );

  precacheAndRoute(manifest);
  cleanupOutdatedCaches();
};
