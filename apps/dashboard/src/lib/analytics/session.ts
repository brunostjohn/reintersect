import { browser, building } from "$app/environment";
import { posthog } from "$lib/posthog";

const isDeployed = (import.meta.env.APP_DEPLOYMENT_ENV ?? "undeployed") !== "undeployed";

export const currentAnalyticsSessionId = (): string | undefined => {
  if (!(browser && !building && isDeployed)) return undefined;

  const sessionId = posthog.get_session_id();

  return sessionId.length === 0 ? undefined : sessionId;
};
