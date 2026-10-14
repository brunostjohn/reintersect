import type { StructuringTask } from "@reintersect/chat-structuring/contract";
import type { Option } from "effect";
import type { ReasoningEffort } from "#ai";

export const STRUCTURING_PROVIDERS = ["rules", "openrouter", "reintersect-ml"] as const;

export type StructuringProvider = (typeof STRUCTURING_PROVIDERS)[number];

export const SERVICE_TIERS = ["standard", "fast", "ultrafast"] as const;

export type ServiceTier = (typeof SERVICE_TIERS)[number];

export type RouteRole = "primary" | "shadow";

export interface ProviderRoute {
  readonly provider: StructuringProvider;
  readonly model: string;
  readonly reasoning: ReasoningEffort;
  readonly tier?: ServiceTier;
}

export interface TaskRoute {
  readonly task: StructuringTask;
  readonly primary: ProviderRoute;
  readonly shadow: Option.Option<ProviderRoute>;
  readonly fallback: ProviderRoute;
}

export interface RouteCallContext {
  readonly organizationId: string;
  readonly teamId: string;
  readonly task: StructuringTask;
  readonly role: RouteRole;
  readonly pass: string;
}

export interface RoutedValue<A> {
  readonly value: A;
  readonly route: ProviderRoute;
  readonly unavailable: Option.Option<ProviderRoute>;
}

export type ShadowOutcome<A> =
  | { readonly _tag: "Served"; readonly routed: RoutedValue<A> }
  | { readonly _tag: "Unavailable"; readonly route: ProviderRoute }
  | { readonly _tag: "Failed"; readonly route: ProviderRoute };
