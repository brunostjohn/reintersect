import { platform } from "@todesktop/client-core";

// window.todesktop is injected by ToDesktop's preload before page scripts run,
// so detection is synchronous. This is the ONLY place that may call
// platform.todesktop directly — everything else goes through useIsDesktop.
// The dormant legacy Electron shell (apps/desktop) is intentionally not
// detected; it behaves like the web app.
const isDesktopEnv = typeof window !== "undefined" && platform.todesktop.isDesktopApp();

class UseIsDesktopStore {
  get current() {
    return isDesktopEnv;
  }
}

const store = new UseIsDesktopStore();

export type DesktopStore = UseIsDesktopStore;
export const useIsDesktop = () => store;
