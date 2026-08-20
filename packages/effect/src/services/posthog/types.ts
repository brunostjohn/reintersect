import type { FeatureFlagsAndTypes, PromptsAndArgs } from "#types/index";

export interface IdentifyMessage {
  distinctId: string;
  properties?: Record<string, unknown>;
  propertiesOnce?: Record<string, unknown>;
}

export interface GroupIdentifyMessage {
  groupType: string;
  groupKey: string;
  properties?: Record<string, unknown>;
}

export interface GetPromptOptions {
  cacheTtlSeconds?: number;
  fallback?: string;
  version?: number;
}

export type PromptArgs<T extends keyof PromptsAndArgs> = PromptsAndArgs[T] extends undefined
  ? []
  : [args: PromptsAndArgs[T]];

export type PosthogPromptArgs<T extends PosthogPrompts> = PromptsAndArgs[T];

export type PosthogPrompts = keyof PromptsAndArgs;

export type FeatureFlagNames = keyof FeatureFlagsAndTypes;

export type GetFeatureFlagOnlyIfBoolean<T extends FeatureFlagNames> =
  T extends keyof FeatureFlagsAndTypes
    ? FeatureFlagsAndTypes[T]["type"] extends boolean
      ? T
      : never
    : never;

export type GetFeatureFlagOnlyIfString<T extends FeatureFlagNames> =
  T extends keyof FeatureFlagsAndTypes
    ? FeatureFlagsAndTypes[T]["type"] extends string | undefined
      ? T
      : never
    : never;

export type GetFeatureFlagOnlyIfHasPayload<T extends FeatureFlagNames> =
  T extends keyof FeatureFlagsAndTypes
    ? FeatureFlagsAndTypes[T]["payload"] extends never
      ? never
      : T
    : never;

export type FeatureFlagsOnlyBoolean = GetFeatureFlagOnlyIfBoolean<FeatureFlagNames>;
export type FeatureFlagsOnlyString = GetFeatureFlagOnlyIfString<FeatureFlagNames>;
export type FeatureFlagsOnlyHasPayload = GetFeatureFlagOnlyIfHasPayload<FeatureFlagNames>;
