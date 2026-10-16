import type {
  AppPublishBlockedReason,
  AppPublishRequestViewSchema,
} from "@reintersect/backend/client";
import type { ConfigIssue } from "./types";

export type AppPublishRequest = typeof AppPublishRequestViewSchema.Type;

export type PublishView =
  | { readonly _tag: "loading" }
  | { readonly _tag: "failed" }
  | { readonly _tag: "notFound" }
  | { readonly _tag: "unavailable" }
  | { readonly _tag: "ready"; readonly request: AppPublishRequest };

export interface PublishBlocked {
  readonly _tag: "blocked";
  readonly reason: typeof AppPublishBlockedReason.Type;
  readonly message: string;
}

export type PublishProblem = PublishBlocked | { readonly _tag: "suspended" };

export type PublishOutcome =
  | PublishProblem
  | { readonly _tag: "decided"; readonly request: AppPublishRequest }
  | { readonly _tag: "config"; readonly issues: ReadonlyArray<ConfigIssue> }
  | { readonly _tag: "stale" }
  | { readonly _tag: "failed" };
