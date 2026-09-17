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

export interface EvaluateFeatureFlagOptions {
  readonly distinctId: string;
  readonly groups?: Record<string, string>;
  readonly groupProperties?: Record<string, Record<string, string>>;
  readonly personProperties?: Record<string, string>;
}
