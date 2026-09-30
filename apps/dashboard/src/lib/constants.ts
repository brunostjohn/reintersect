import { m } from "@reintersect/copy/messages";
import { dev as svelteDev } from "$app/environment";
import {
  isPortlessDashboardLocation,
  resolveServiceOrigin,
  type ServiceName,
} from "$lib/serviceOrigins";

const resolveRuntimeLocation = () => {
  if (typeof globalThis.location === "undefined") return undefined;
  return globalThis.location;
};

const runtimeLocation = resolveRuntimeLocation();
const devHost = runtimeLocation?.hostname || "localhost";
const isPlaywright = String(import.meta.env.VITE_PLAYWRIGHT) === "true";
const isSandboxPreview = String(import.meta.env.VITE_SANDBOX_PREVIEW) === "true";
const isPortlessDev = runtimeLocation ? isPortlessDashboardLocation(runtimeLocation) : false;
const deploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV ?? "undeployed";

const stackServiceUrls: Partial<Record<ServiceName, string>> = {
  api: import.meta.env.VITE_STACK_BACKEND_URL,
  dashboard: import.meta.env.VITE_STACK_DASHBOARD_URL,
  search: import.meta.env.VITE_STACK_MEILISEARCH_URL,
  zero: import.meta.env.VITE_STACK_ZERO_URL,
};

export const dev = svelteDev || isPlaywright;
export const localRuntime = dev || isPortlessDev;

const resolveServiceUrl = (service: ServiceName, devPort: string) => {
  if ((isPlaywright || isSandboxPreview) && stackServiceUrls[service]) {
    return stackServiceUrls[service];
  }
  if (dev && !isPortlessDev) return `http://${devHost}:${devPort}`;
  return resolveServiceOrigin({ deploymentEnvironment, location: runtimeLocation, service });
};

export const API_URL = resolveServiceUrl("api", isPlaywright ? "3007" : "3000");

export const DASHBOARD_URL = resolveServiceUrl("dashboard", isPlaywright ? "5177" : "5173");

export const ZERO_URL = resolveServiceUrl("zero", isPlaywright ? "4747" : "4848");

export const MEILISEARCH_URL = resolveServiceUrl("search", isPlaywright ? "7707" : "7700");

export const SHARE_URL = resolveServiceUrl("shared", "5178");

export const WORKSPACE_FALLBACK_NAME = m.common_labels_your_workspace();

// mode-watcher's own default storage key, restated here for the pre-paint theme bootstrap
// in src/app.html, which cannot import anything. constants.test.ts pins the two together.
//
// Deliberately not customised via <ModeWatcher modeStorageKey={…} />: `userPrefersMode`
// is constructed at module evaluation against this default, before any prop is applied,
// so a custom key is read too late and the bootstrap's choice gets overwritten on mount.
//
// About that bootstrap, since app.html is copied verbatim into every served document and
// cannot carry commentary of its own:
//
//   - It exists because mode-watcher's own FOUC snippet cannot work here. That snippet is
//     written through {@html} inside <svelte:head>, and Svelte never executes scripts
//     created that way on the client; with `ssr = false` there is no server-rendered path
//     that would emit it instead. Hence <ModeWatcher disableHeadScriptInjection />.
//   - It must stay behaviourally identical to mode-watcher's `setInitialMode`: same key,
//     the "dark" class on documentElement, and `style.colorScheme`.
//   - Storage access is wrapped in try/catch because localStorage throws in private mode
//     and some embedded webviews, and the script runs before anything could recover.
//   - Never name a `%sveltekit.*%` placeholder anywhere else in app.html. Substitution is
//     a plain string replace, so a second mention swallows the real content — a comment
//     mentioning the head placeholder once broke the whole document that way.
export const MODE_STORAGE_KEY = "mode-watcher-mode";
