import type {
  AnalyticsPropertyValue,
  CaptureArgs,
  FrontendAnalyticsContext,
  FrontendAnalyticsEvent,
  FrontendAnalyticsProperties,
  NormalizedAnalyticsValue,
} from "$lib/analytics/types";
import { browser, building } from "$app/environment";
import { getOnboardingFlowId } from "$lib/analytics/onboardingFlow";
import { posthog } from "$lib/posthog";
import { getProduct } from "$lib/product";

export * from "$lib/analytics/types";

let context: FrontendAnalyticsContext = {};

const deploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV ?? "undeployed";
const isDeployed = deploymentEnvironment !== "undeployed";
const analyticsEnvironment = deploymentEnvironment === "production" ? "production" : "development";

const analyticsAppVersion = import.meta.env.VITE_APP_VERSION || "unspecified";

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && value.constructor === Object;

const normalizeValue = (value: AnalyticsPropertyValue): NormalizedAnalyticsValue | undefined => {
  if (value === undefined) return undefined;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => normalizeValue(item))
      .filter((item): item is NormalizedAnalyticsValue => item !== undefined);
  }

  if (isPlainObject(value)) {
    return normalizeProperties(value as Record<string, AnalyticsPropertyValue>);
  }

  return value as NormalizedAnalyticsValue;
};

const normalizeProperties = (
  properties: Record<string, AnalyticsPropertyValue>,
): Record<string, NormalizedAnalyticsValue> => {
  const normalized: Record<string, NormalizedAnalyticsValue> = {};

  for (const [key, value] of Object.entries(properties)) {
    const normalizedValue = normalizeValue(value);
    if (normalizedValue !== undefined) normalized[key] = normalizedValue;
  }

  return normalized;
};

const standardProperties = (): Record<string, AnalyticsPropertyValue> => ({
  app_version: analyticsAppVersion,
  environment: analyticsEnvironment,
  member_id: context.memberId,
  surface: "frontend",
  product: getProduct(),
  user_id: context.userId,
  workspace_id: context.workspaceId,
});

export const setAnalyticsContext = (nextContext: FrontendAnalyticsContext) => {
  context = nextContext;
};

export const clearAnalyticsContext = () => {
  context = {};
};

export const analyticsUserId = () => context.userId ?? null;

const capture = <E extends FrontendAnalyticsEvent>(event: E, ...[properties]: CaptureArgs<E>) => {
  if (!(browser && !building && isDeployed)) return;

  try {
    posthog.capture(
      event,
      normalizeProperties({
        ...(properties as FrontendAnalyticsProperties<E> | undefined),
        ...standardProperties(),
        ...(event.startsWith("onboarding_") ? { onboarding_flow_id: getOnboardingFlowId() } : {}),
      }),
    );
  } catch {
    return;
  }
};

export const analytics = {
  capture,
};
