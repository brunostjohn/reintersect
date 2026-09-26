import type { ActivitySession } from "@reintersect/database";
import type { WebReferenceTarget } from "#schema/externalReferences/web";
import { Schema } from "effect";

export const WebCrawlTriggerSchema = Schema.Literal(
  "bind",
  "hover",
  "agent",
  "viewer",
  "bookmark",
  "sweep",
);

export type WebCrawlTrigger = typeof WebCrawlTriggerSchema.Type;

export const WebCrawlRequesterSchema = Schema.Struct({
  memberId: Schema.String,
  orgId: Schema.String,
  userId: Schema.String,
});

export type WebCrawlRequester = ActivitySession;

export interface ScheduleWebPageCrawlOptions {
  readonly normalizedUrl: string;
  readonly trigger: WebCrawlTrigger;
  readonly requestedBy?: WebCrawlRequester;
  readonly force?: boolean;
}

export interface ResolveWebReferenceOptions {
  readonly orgId: string;
  readonly target: WebReferenceTarget;
  readonly requestedBy?: WebCrawlRequester;
  readonly trigger: WebCrawlTrigger;
}
