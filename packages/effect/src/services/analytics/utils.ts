import type {
  AnalyticsProperties,
  AnalyticsPropertyValue,
  AnalyticsSubject,
  NormalizedAnalyticsValue,
} from "./types";
import { Effect } from "effect";

const isProduction = (value: string | undefined) => value === "production";

export const analyticsEnvironment =
  isProduction(process.env.APP_ENV) || isProduction(process.env.APP_STAGE)
    ? "production"
    : "development";

declare const COMMIT_SHORT_SHA: string | undefined;

export const analyticsAppVersion =
  process.env.RAILWAY_GIT_COMMIT_SHA ??
  (typeof COMMIT_SHORT_SHA !== "undefined" ? COMMIT_SHORT_SHA : undefined) ??
  "unspecified";

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && value.constructor === Object;

export const normalizeValue = (
  value: AnalyticsPropertyValue,
): NormalizedAnalyticsValue | undefined => {
  if (value === undefined) return undefined;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return (value as readonly AnalyticsPropertyValue[])
      .map((item) => normalizeValue(item))
      .filter((item): item is NormalizedAnalyticsValue => item !== undefined);
  }
  if (isPlainObject(value)) {
    return normalizeProperties(value as AnalyticsProperties);
  }
  return value as NormalizedAnalyticsValue;
};

export const normalizeProperties = (
  properties: AnalyticsProperties,
): Record<string, NormalizedAnalyticsValue> => {
  const normalized: Record<string, NormalizedAnalyticsValue> = {};

  for (const [key, value] of Object.entries(properties)) {
    const normalizedValue = normalizeValue(value);
    if (normalizedValue !== undefined) normalized[key] = normalizedValue;
  }

  return normalized;
};

export const standardProperties = (subject: AnalyticsSubject): AnalyticsProperties => ({
  app_version: analyticsAppVersion,
  circle_id: subject.circleId,
  environment: analyticsEnvironment,
  member_id: subject.memberId,
  surface: "backend",
  user_id: subject.userId,
  workspace_id: subject.orgId,
});

export const normalizeGroups = (subject: AnalyticsSubject): Record<string, string> => {
  const groups: Record<string, string> = {};
  if (subject.orgId) groups.company = subject.orgId;
  if (subject.circleId) groups.team = subject.circleId;
  return groups;
};

export const normalizeTimestamp = (timestamp: Date | string | undefined): Date | undefined => {
  if (!timestamp) return new Date();
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
};

export const logAnalyticsFailure = (
  operation: "capture" | "identify" | "group_identify",
  subject: AnalyticsSubject,
  context: Record<string, unknown>,
) =>
  Effect.logWarning("Analytics operation failed", {
    ...context,
    circle_id: subject.circleId,
    member_id: subject.memberId,
    operation,
    user_id: subject.userId,
    workspace_id: subject.orgId,
  });

export const runBestEffort = (
  effect: Effect.Effect<void, unknown>,
  onFailure: Effect.Effect<void>,
): Effect.Effect<void, never> =>
  effect.pipe(
    Effect.catchAllCause((cause) =>
      onFailure.pipe(Effect.zipRight(Effect.logWarning("Analytics failure cause", { cause }))),
    ),
    Effect.asVoid,
  );
