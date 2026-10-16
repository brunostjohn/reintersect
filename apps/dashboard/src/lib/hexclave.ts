import { betterAuthTokenStore, HexclaveClientApp } from "@hexclave/js";
import { browser, building } from "$app/environment";
import { analyticsUserId } from "$lib/analytics";
import { scrubHexclaveEvent } from "$lib/analytics/hexclaveEvents";
import { auth } from "$lib/authClient";
import { localRuntime } from "$lib/constants";
import {
  PUBLIC_HEXCLAVE_PROJECT_ID_PROD,
  PUBLIC_HEXCLAVE_PROJECT_ID_STAGING,
} from "$env/static/public";

const HEXCLAVE_API_URL = "https://api.hexclave.com";

const deploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV ?? "undeployed";

const projectId =
  deploymentEnvironment === "production"
    ? PUBLIC_HEXCLAVE_PROJECT_ID_PROD
    : PUBLIC_HEXCLAVE_PROJECT_ID_STAGING;

const recordsAnalytics =
  browser &&
  !building &&
  !localRuntime &&
  deploymentEnvironment !== "undeployed" &&
  projectId !== "";

if (recordsAnalytics) {
  new HexclaveClientApp({
    baseUrl: HEXCLAVE_API_URL,
    projectId,
    tokenStore: betterAuthTokenStore({
      getSessionId: analyticsUserId,
      getToken: async () => (await auth.token()).data?.token ?? null,
      subscribe: (onSessionChange) => auth.$store.atoms.$sessionSignal.listen(onSessionChange),
    }),
    redirectMethod: "none",
    devTool: false,
    analytics: {
      replays: { enabled: false },
      ignoreClickSelector: ".ph-no-capture",
      sanitizeEvent: scrubHexclaveEvent,
    },
  });
}
