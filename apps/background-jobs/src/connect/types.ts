import type {
  ConnectDelivery,
  ConnectPeerKind,
  TeamConnectionPeer,
} from "@reintersect/database/generatedClient";
import {
  Context,
  Data,
  Duration,
  type Effect,
  type FiberMap,
  type HashMap,
  type Option,
  type Queue,
  type Ref,
  Schema,
  type Stream,
} from "effect";

export const CONNECT_DRAIN_POLL_INTERVAL = Duration.seconds(5);

export const CONNECT_DRAIN_FAILURE_BACKOFF = Duration.seconds(5);

export const CONNECT_LANE_LEASE = Duration.minutes(5);

export const CONNECT_LANE_BATCH = 50;

export const CONNECT_LANE_CONCURRENCY = 8;

export const CONNECT_LANE_SELECTION_LIMIT = 200;

export const CONNECT_MAX_ATTEMPTS = 16;

export const CONNECT_RETRY_BASE = Duration.seconds(2);

export const CONNECT_RETRY_CAP = Duration.minutes(60);

export const CONNECT_RATE_LIMIT_MIN = Duration.seconds(1);

export const CONNECT_RATE_LIMIT_MAX = Duration.minutes(15);

export const CONNECT_RESUME_SLACK = Duration.millis(10);

export const CONNECT_FILE_STAGING_CONCURRENCY = 4;

export const CONNECT_PARENT_NOT_SHARED_CODE = "parent_not_shared";

export const CONNECT_PARENT_UNAVAILABLE_CODE = "parent_unavailable";

export const CONNECT_PARENT_PENDING_CODE = "parent_pending";

export const CONNECT_NOT_POSTABLE_CODE = "not_postable";

export const CONNECT_SLACK_ONLY_CODE = "slack_only";

export const CONNECT_CHAT_MESSAGE_CODE = "chat_message";

export const CONNECT_CHAT_CONVERSATION_CODE = "chat_conversation";

export const CONNECT_INSERT_DEAD_CODE = "insert_dead";

export const CONNECT_ECHO_UNCONFIRMED_CODE = "echo_unconfirmed";

export class ConnectApplyRetryableError extends Schema.TaggedError<ConnectApplyRetryableError>()(
  "ConnectApplyRetryableError",
  { code: Schema.String },
) {}

export class ConnectApplyRateLimitedError extends Schema.TaggedError<ConnectApplyRateLimitedError>()(
  "ConnectApplyRateLimitedError",
  { retryAfterMs: Schema.Number },
) {}

export class ConnectApplyRowTerminalError extends Schema.TaggedError<ConnectApplyRowTerminalError>()(
  "ConnectApplyRowTerminalError",
  { code: Schema.String },
) {}

export class ConnectApplyPeerTerminalError extends Schema.TaggedError<ConnectApplyPeerTerminalError>()(
  "ConnectApplyPeerTerminalError",
  { code: Schema.String },
) {}

export type ApplyDeliveryError =
  | ConnectApplyRetryableError
  | ConnectApplyRateLimitedError
  | ConnectApplyRowTerminalError
  | ConnectApplyPeerTerminalError;

export type ApplyOutcome = Data.TaggedEnum<{
  // biome-ignore lint/complexity/noBannedTypes: Data.TaggedEnum spells a field-less variant as {}.
  delivered: {};
  skipped: { readonly reason: string };
}>;

export const ApplyOutcome = Data.taggedEnum<ApplyOutcome>();

export interface ApplyDeliveryOptions {
  readonly delivery: ConnectDelivery;
  readonly sourcePeer: TeamConnectionPeer;
  readonly targetPeer: TeamConnectionPeer;
}

export interface ConnectApplier {
  readonly apply: (
    options: ApplyDeliveryOptions,
  ) => Effect.Effect<ApplyOutcome, ApplyDeliveryError>;
}

export class ConnectAppliers extends Context.Tag(
  "@reintersect/background-jobs/connect/ConnectAppliers",
)<
  ConnectAppliers,
  {
    readonly reintersect: ConnectApplier;
    readonly slack: ConnectApplier;
    readonly discord: ConnectApplier;
  }
>() {}

export class ConnectWake extends Context.Tag("@reintersect/background-jobs/connect/ConnectWake")<
  ConnectWake,
  { readonly signals: Stream.Stream<void> }
>() {}

export type LaneOrigin = "boot" | "wake" | "poll" | "resume";

export type LaneHaltReason =
  | "inactive"
  | "attemptInFlight"
  | "rateLimited"
  | "retryable"
  | "peerTerminal"
  | "leaseLost";

export type LaneOutcome = Data.TaggedEnum<{
  drained: { readonly processed: number };
  halted: { readonly processed: number; readonly reason: LaneHaltReason };
}>;

export const LaneOutcome = Data.taggedEnum<LaneOutcome>();

export interface LaneLeaseOptions {
  readonly peerId: string;
  readonly owner: string;
}

export interface LaneRunner {
  readonly owner: string;
  readonly lanes: FiberMap.FiberMap<string, void, never>;
  readonly permits: Effect.Semaphore;
  readonly running: Ref.Ref<HashMap.HashMap<string, Option.Option<LaneOrigin>>>;
  readonly resumes: FiberMap.FiberMap<string, void, never>;
  readonly resumed: Queue.Queue<void>;
}

export interface DrainLaneOptions {
  readonly targetPeer: TeamConnectionPeer;
  readonly owner: string;
}

export interface LaneRow {
  readonly delivery: ConnectDelivery;
  readonly targetPeer: TeamConnectionPeer;
  readonly sourceKind: Option.Option<ConnectPeerKind>;
  readonly now: Date;
}
