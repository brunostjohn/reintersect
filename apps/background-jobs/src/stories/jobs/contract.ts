import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import type { WindowUrgency } from "#stories/assign/types";
import { createHash } from "node:crypto";
import { Array, Duration, Predicate, Schema } from "effect";
import { STORY_DETECTION_TRIGGERS } from "#stories/themes/types";

export const SWEEP_STORY_UNITS_JOB = "sweep-story-units";

export const ASSIGN_STORY_UNITS_JOB = "assign-story-units";

export const DETECT_STORY_THEMES_JOB = "detect-story-themes";

export const WRITE_STORY_JOB = "write-story";

export const PURGE_STORY_EVIDENCE_JOB = "purge-story-evidence";

export const RUN_STORY_AGENT_REQUEST_JOB = "run-story-agent-request";

export const MERGE_STORIES_JOB = "merge-stories";

export const SWEEP_STORY_CITATIONS_JOB = "sweep-story-citations";

export const STORY_ASSIGN_CHUNK = 50;

export const STORY_EVIDENCE_PURGE_CHUNK = 200;

export const STORY_EVIDENCE_REF_KINDS = [
  "chatMessage",
  "dmMessage",
  "conversation",
  "agentChat",
  "agentMessage",
  "call",
  "decision",
  "codingSession",
] as const;

export const STORY_WRITE_REASONS = ["window", "manual", "correction"] as const;

export const STORY_AGENT_RUN_ACTIONS = ["run", "undo"] as const;

export const STORY_WRITE_URGENCIES = [
  "urgent",
  "normal",
] as const satisfies ReadonlyArray<WindowUrgency>;

export const SweepStoryUnitsPayload = Schema.Struct({
  organizationId: Schema.optional(Schema.String),
});

export const AssignStoryUnitsPayload = Schema.Struct({
  organizationId: Schema.String,
  roomKey: Schema.String,
  unitKeys: Schema.Array(Schema.String).pipe(
    Schema.minItems(1),
    Schema.maxItems(STORY_ASSIGN_CHUNK),
  ),
});

export const DetectStoryThemesPayload = Schema.Struct({
  organizationId: Schema.optional(Schema.String),
  roomKey: Schema.optional(Schema.String),
  trigger: Schema.Literal(...STORY_DETECTION_TRIGGERS),
});

export const STORY_WRITE_REFRESH_CAUSES = [
  "citations",
  "overBudget",
  "staleNow",
  "audienceOutgrown",
] as const;

export const STORY_RELABEL_SOURCE_KINDS = ["call", "chatMessage", "dmMessage"] as const;

export const STORY_RELABEL_MAX_CHANGES = 12;

const RELABEL_KEY_DIGEST_LENGTH = 16;

export const StorySpeakerCreditSchema = Schema.Struct({
  name: Schema.String,
  probable: Schema.Boolean,
});

export const StorySpeakerChangeSchema = Schema.Struct({
  before: StorySpeakerCreditSchema,
  after: StorySpeakerCreditSchema,
});

export const SpeakersRelabeledCauseSchema = Schema.TaggedStruct("speakersRelabeled", {
  sourceRef: Schema.Struct({
    kind: Schema.Literal(...STORY_RELABEL_SOURCE_KINDS),
    id: Schema.String,
  }),
  changes: Schema.Array(StorySpeakerChangeSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(STORY_RELABEL_MAX_CHANGES),
  ),
});

export const StoryWriteRefreshCauseSchema = Schema.Union(
  Schema.Literal(...STORY_WRITE_REFRESH_CAUSES),
  SpeakersRelabeledCauseSchema,
);

export const storyRefreshCauseName = (cause: typeof StoryWriteRefreshCauseSchema.Type) =>
  Predicate.isString(cause) ? cause : cause._tag;

export const storyRefreshCauseKey = (cause: typeof StoryWriteRefreshCauseSchema.Type) =>
  Predicate.isString(cause)
    ? cause
    : Array.join(
        [
          cause._tag,
          cause.sourceRef.kind,
          cause.sourceRef.id,
          createHash("sha256")
            .update(JSON.stringify(cause.changes))
            .digest("hex")
            .slice(0, RELABEL_KEY_DIGEST_LENGTH),
        ],
        "-",
      );

export const WriteStoryPayload = Schema.Struct({
  storyId: Schema.String,
  reason: Schema.Literal(...STORY_WRITE_REASONS),
  urgency: Schema.Literal(...STORY_WRITE_URGENCIES),
  deadlineAt: Schema.Number,
  refreshCause: Schema.optional(StoryWriteRefreshCauseSchema),
});

export const StoryEvidenceRefSchema = Schema.Struct({
  kind: Schema.Literal(...STORY_EVIDENCE_REF_KINDS),
  id: Schema.String,
});

export const STORY_PURGE_REQUEUE_DELAYS = [
  Duration.minutes(30),
  Duration.hours(2),
  Duration.hours(8),
] as const;

export const PurgeStoryEvidencePayload = Schema.Struct({
  organizationId: Schema.String,
  refs: Schema.Array(StoryEvidenceRefSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(STORY_EVIDENCE_PURGE_CHUNK),
  ),
  restartKey: Schema.optional(Schema.String),
  requeue: Schema.optional(Schema.Int.pipe(Schema.between(1, STORY_PURGE_REQUEUE_DELAYS.length))),
});

export const SweepStoryCitationsPayload = Schema.Struct({});

export const RunStoryAgentRequestPayload = Schema.Struct({
  runId: Schema.String,
  action: Schema.Literal(...STORY_AGENT_RUN_ACTIONS),
});

export const MergeStoriesPayload = Schema.Struct({
  organizationId: Schema.String,
  storyId: Schema.String,
  intoStoryId: Schema.String,
  requestedByMemberId: Schema.String,
});

export const STORY_WRITE_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.minutes(20),
  maximumDuration: Duration.hours(3),
  maximumCount: 12,
};

export const STORY_WRITE_URGENT_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.minutes(2),
  maximumDuration: Duration.minutes(10),
};

export const STORY_SWEEP_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const STORY_ASSIGN_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const STORY_DETECT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

export const STORY_WRITE_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 10_000, jitter: 0.2 },
} as const;

export const STORY_PURGE_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const STORY_AGENT_RUN_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const STORY_MERGE_JOB_OPTIONS = {
  attempts: 4,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const storyWriteWindowKey = (storyId: string) => `story-write:${storyId}`;
