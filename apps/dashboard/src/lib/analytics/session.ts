import { browser, building } from "$app/environment";
import { posthog } from "$lib/posthog";

const isProductionDeployment = import.meta.env.APP_DEPLOYMENT_ENV === "production";

export const currentAnalyticsSessionId = (): string | undefined => {
  if (!(browser && !building && isProductionDeployment)) return undefined;

  const sessionId = posthog.get_session_id();

  return sessionId.length === 0 ? undefined : sessionId;
};
