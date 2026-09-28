import type {
  CircleAgentActionEffect,
  CircleAgentActionKind,
  CircleAgentActionStatus,
} from "@reintersect/database/generatedClient";
import type { Option } from "effect";
import { Brand, Schema } from "effect";

export type CircleAgentSource =
  | { readonly kind: "post"; readonly postId: string }
  | { readonly kind: "reply"; readonly replyId: string };

export const CircleAgentFailureCategory = Schema.Literal(
  "not_connected",
  "no_permission",
  "rejected",
  "timeout",
  "unknown",
);

export type CircleAgentFailureCategory = typeof CircleAgentFailureCategory.Type;

export type CommittedStartedActionId = string & Brand.Brand<"CommittedStartedActionId">;

export const CommittedStartedActionId = Brand.nominal<CommittedStartedActionId>();

export type CircleAgentFinishedActionStatus = Exclude<CircleAgentActionStatus, "started">;

export interface CircleAgentActionRecord {
  readonly id: string;
  readonly kind: CircleAgentActionKind;
  readonly effect: CircleAgentActionEffect;
  readonly toolkit: Option.Option<string>;
  readonly toolName: string;
  readonly status: CircleAgentActionStatus;
  readonly targetUrl: Option.Option<string>;
  readonly targetRef: Option.Option<string>;
  readonly failureCategory: Option.Option<CircleAgentFailureCategory>;
  readonly createdAt: Date;
  readonly completedAt: Option.Option<Date>;
}
