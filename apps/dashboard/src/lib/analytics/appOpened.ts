import { browser, building } from "$app/environment";
import { analytics } from "$lib/analytics";
import { posthog } from "$lib/posthog";
import { getProduct } from "$lib/product";

const SESSION_MARKER_KEY = "reintersect::analytics::appOpenedSession";

const readMarker = () => {
  try {
    return localStorage.getItem(SESSION_MARKER_KEY);
  } catch {
    return null;
  }
};

const writeMarker = (sessionId: string) => {
  try {
    localStorage.setItem(SESSION_MARKER_KEY, sessionId);
  } catch {
    return;
  }
};

export const captureAppOpened = (_isDesktop: boolean) => {
  if (!(browser && !building)) return;

  const sessionId = posthog.get_session_id();
  if (!sessionId || readMarker() === sessionId) return;

  writeMarker(sessionId);
  analytics.capture("app_opened", { app_surface: getProduct() });
};
