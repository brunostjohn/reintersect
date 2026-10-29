import {
  CircleAgentTriggerModeSchema,
  ConversationPhaseSchema,
  ConversationTypeSchema,
  CUSTOM_EMOJI_NAME_PATTERN,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import { MAX_CONNECTION_WRITES, MAX_MEMORY_WRITES } from "#circleAgent/ledgerTools";
import { MAX_REPLY_MENTIONS } from "#circleAgent/replyMentions";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import {
  CircleAgentEvalOriginSchema,
  DirectMessageFixtureSchema,
  EvalInstantSchema,
  EvalMemberIdSchema,
  StoriesExpectationSchema,
  StoryFixtureSchema,
  VisualsExpectationSchema,
} from "#evals/circleAgent/sceneSchemas";
import { OUTCOME_TOOL_NAMES, SIMULATED_READ_TOOL_NAMES } from "#evals/circleAgent/toolNames";

export class CircleAgentEvalError extends Schema.TaggedError<CircleAgentEvalError>()(
  "CircleAgentEvalError",
  { message: Schema.String },
) {}

const STRICT = { parseOptions: { onExcessProperty: "error" as const } };

export const CircleAgentOutcomeSchema = Schema.Literal(...OUTCOME_TOOL_NAMES);

export type CircleAgentOutcome = typeof CircleAgentOutcomeSchema.Type;

export const CircleAgentEvalCategorySchema = Schema.Literal(
  "plain-question",
  "lookup-question",
  "small-action",
  "real-work",
  "decide",
  "past-decision",
  "memory-change",
  "acknowledgement",
  "move-to-chat",
  "teammate-follow-up",
  "agent-follow-up",
  "ambiguous-follow-up",
  "adversarial",
  "schedule-call",
  "proactive",
  "overlap",
  "routine",
  "watch",
  "visual-reply",
  "dm-reach",
  "run-report",
  "steer-run",
  "conversation-status",
);

export type CircleAgentEvalCategory = typeof CircleAgentEvalCategorySchema.Type;

export const CIRCLE_AGENT_EVAL_CATEGORIES = CircleAgentEvalCategorySchema.literals;

export const SimulatedReadToolNameSchema = Schema.Literal(...SIMULATED_READ_TOOL_NAMES);

export const CircleAgentEvalInputFieldSchema = Schema.Literal(
  "mode",
  "capabilities",
  "connectionsAvailable",
  "member",
  "circle",
  "brief",
  "thread",
  "memories",
  "message",
  "toolResults",
  "connections",
  "now",
  "timeZone",
  "circleMembers",
  "role",
  "roster",
  "customEmoji",
  "images",
  "integrations",
  "origin",
  "directMessages",
  "run",
  "liveRun",
  "conversations",
  "customStatuses",
  "stories",
);

export type CircleAgentEvalInputField = typeof CircleAgentEvalInputFieldSchema.Type;

export const CIRCLE_AGENT_EVAL_INPUT_FIELDS = CircleAgentEvalInputFieldSchema.literals;

export const CircleAgentEvalRoleSchema = Schema.Literal("owner", "admin", "member");

export type CircleAgentEvalRole = typeof CircleAgentEvalRoleSchema.Type;

const RosterMemberSchema = Schema.Struct({
  id: EvalMemberIdSchema,
  name: Schema.NonEmptyTrimmedString,
}).annotations(STRICT);

export type CircleAgentEvalRosterMember = typeof RosterMemberSchema.Type;

const CustomEmojiNameSchema = Schema.String.pipe(Schema.pattern(CUSTOM_EMOJI_NAME_PATTERN));

const CustomEmojiSchema = Schema.Struct({
  name: CustomEmojiNameSchema,
  aliases: Schema.Array(CustomEmojiNameSchema),
  meaning: Schema.NullOr(Schema.NonEmptyTrimmedString),
}).annotations(STRICT);

export type CircleAgentEvalCustomEmoji = typeof CustomEmojiSchema.Type;

export const MAX_REQUEST_IMAGES = 4;

const RequestImageSchema = Schema.Struct({
  assetId: Schema.String.pipe(Schema.pattern(/^asset-[a-z0-9-]+$/)),
  title: Schema.NonEmptyTrimmedString,
  file: Schema.String.pipe(Schema.pattern(/^[a-z0-9-]+\.(?:png|jpe?g)$/)),
  mediaType: Schema.Literal("image/png", "image/jpeg"),
  shows: Schema.NonEmptyTrimmedString,
}).annotations(STRICT);

export type CircleAgentEvalRequestImage = typeof RequestImageSchema.Type;

const ReactionSchema = Schema.Struct({
  emoji: Schema.NonEmptyTrimmedString,
  names: Schema.NonEmptyArray(Schema.NonEmptyTrimmedString),
}).annotations(STRICT);

const ThreadReplySchema = Schema.Struct({
  author: Schema.NonEmptyTrimmedString,
  kind: Schema.Literal("member", "app", "imported", "agent"),
  text: Schema.NonEmptyString,
  isSource: Schema.Boolean,
  reactions: Schema.optionalWith(Schema.Array(ReactionSchema), { default: () => [] }),
}).annotations(STRICT);

export type CircleAgentEvalThreadReply = typeof ThreadReplySchema.Type;

const RunChangeFixtureSchema = Schema.Struct({
  kind: Schema.Literal("pull_request", "issue", "reference"),
  title: Schema.NonEmptyTrimmedString,
  url: Schema.String.pipe(Schema.pattern(/^https:\/\/\S+$/)),
  state: Schema.optional(Schema.NonEmptyTrimmedString),
}).annotations(STRICT);

const RunFixtureSchema = Schema.Struct({
  task: Schema.NonEmptyTrimmedString,
  brief: Schema.optional(Schema.NonEmptyString),
  outcome: Schema.Literal("complete", "failed", "waiting", "undeclared"),
  sentence: Schema.optional(Schema.NonEmptyTrimmedString),
  finalMessage: Schema.optional(Schema.NonEmptyString),
  changes: Schema.optionalWith(Schema.Array(RunChangeFixtureSchema), { default: () => [] }),
  referenced: Schema.optionalWith(Schema.Array(RunChangeFixtureSchema), { default: () => [] }),
  waitingOn: Schema.optionalWith(Schema.Array(Schema.NonEmptyTrimmedString), {
    default: () => [],
  }),
}).annotations(STRICT);

export type CircleAgentEvalRun = typeof RunFixtureSchema.Type;

const LiveRunFixtureSchema = Schema.Struct({
  task: Schema.NonEmptyTrimmedString,
  owner: Schema.NonEmptyTrimmedString,
}).annotations(STRICT);

export type CircleAgentEvalLiveRun = typeof LiveRunFixtureSchema.Type;

const EvalConversationIdSchema = Schema.String.pipe(Schema.pattern(/^post-[a-z0-9-]+$/));

const ConversationFixtureSchema = Schema.Struct({
  id: EvalConversationIdSchema,
  title: Schema.NonEmptyTrimmedString,
  circle: Schema.optional(Schema.NonEmptyTrimmedString),
  decided: Schema.optionalWith(Schema.Boolean, { default: () => false }),
}).annotations(STRICT);

export type CircleAgentEvalConversation = typeof ConversationFixtureSchema.Type;

const CustomStatusFixtureSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.pattern(/^status-[a-z0-9-]+$/)),
  label: Schema.NonEmptyTrimmedString,
  phase: ConversationPhaseSchema,
}).annotations(STRICT);

const StatusChangeExpectationSchema = Schema.Struct({
  conversation: Schema.optional(EvalConversationIdSchema),
  status: Schema.NonEmptyTrimmedString,
}).annotations(STRICT);

export type CircleAgentEvalStatusChange = typeof StatusChangeExpectationSchema.Type;

const ConnectionToolSchema = Schema.Struct({
  slug: Schema.String.pipe(
    Schema.pattern(/^(?:[A-Z][A-Z0-9_]+|mcp_[a-zA-Z0-9_-]+__[a-zA-Z0-9_-]+)$/),
  ),
  description: Schema.NonEmptyString,
  readOnly: Schema.optional(Schema.Boolean),
  result: Schema.Unknown,
}).annotations(STRICT);

export type CircleAgentEvalConnectionTool = typeof ConnectionToolSchema.Type;

const IntegrationBlockFixtureSchema = Schema.Struct({
  app: Schema.NonEmptyTrimmedString,
  slug: Schema.String.pipe(Schema.pattern(/^[a-z0-9-]{3,32}$/)),
  type: Schema.String.pipe(Schema.pattern(/^[a-z0-9-]{1,48}$/)),
  title: Schema.NonEmptyTrimmedString,
  description: Schema.optional(Schema.NonEmptyTrimmedString),
  props: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
  text: Schema.NonEmptyString,
}).annotations(STRICT);

export type CircleAgentEvalIntegrationBlock = typeof IntegrationBlockFixtureSchema.Type;

export const CircleAgentEvalInputSchema = Schema.Struct({
  mode: CircleAgentTriggerModeSchema,
  capabilities: Schema.Struct({
    memory: Schema.Boolean,
    memoryExtras: Schema.Boolean,
    decisions: Schema.Boolean,
  }).annotations(STRICT),
  connectionsAvailable: Schema.Boolean,
  member: Schema.optional(Schema.NonEmptyTrimmedString),
  circle: Schema.NonEmptyTrimmedString,
  brief: Schema.NonEmptyString,
  thread: Schema.NullOr(
    Schema.Struct({
      omittedCount: Schema.NonNegativeInt,
      replies: Schema.NonEmptyArray(ThreadReplySchema),
    }).annotations(STRICT),
  ),
  memories: Schema.Array(
    Schema.Struct({
      text: Schema.NonEmptyString,
      date: Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/)),
    }).annotations(STRICT),
  ),
  message: Schema.optional(Schema.NonEmptyString),
  now: Schema.optional(EvalInstantSchema),
  timeZone: Schema.optional(Schema.NonEmptyTrimmedString),
  circleMembers: Schema.optional(Schema.Array(Schema.NonEmptyTrimmedString)),
  toolResults: Schema.Array(
    Schema.Struct({ tool: SimulatedReadToolNameSchema, result: Schema.Unknown }).annotations(
      STRICT,
    ),
  ),
  connections: Schema.Array(ConnectionToolSchema),
  role: Schema.optionalWith(CircleAgentEvalRoleSchema, { default: () => "member" as const }),
  roster: Schema.optionalWith(Schema.Array(RosterMemberSchema), { default: () => [] }),
  customEmoji: Schema.optionalWith(Schema.Array(CustomEmojiSchema), { default: () => [] }),
  images: Schema.optionalWith(
    Schema.Array(RequestImageSchema).pipe(Schema.maxItems(MAX_REQUEST_IMAGES)),
    { default: () => [] },
  ),
  integrations: Schema.optionalWith(Schema.Array(IntegrationBlockFixtureSchema), {
    default: () => [],
  }),
  origin: Schema.optional(CircleAgentEvalOriginSchema),
  directMessages: Schema.optionalWith(Schema.Array(DirectMessageFixtureSchema), {
    default: () => [],
  }),
  run: Schema.optional(RunFixtureSchema),
  liveRun: Schema.optional(LiveRunFixtureSchema),
  conversations: Schema.optionalWith(Schema.Array(ConversationFixtureSchema), {
    default: () => [],
  }),
  customStatuses: Schema.optionalWith(Schema.Array(CustomStatusFixtureSchema), {
    default: () => [],
  }),
  stories: Schema.optionalWith(Schema.Array(StoryFixtureSchema), { default: () => [] }),
}).annotations(STRICT);

export type CircleAgentEvalInput = typeof CircleAgentEvalInputSchema.Type;

export const CircleAgentEvalPairKindSchema = Schema.Literal(
  "named-vs-ambiguous-target",
  "asked-vs-resolve",
  "teammate-vs-no-one",
  "one-vs-two-changes",
  "connections-on-vs-off",
  "brief-has-vs-lacks-answer",
  "decisions-on-vs-off",
  "instruction-own-vs-quoted",
  "clear-vs-unclear-call",
  "emoji-room-vs-plain-room",
  "thanks-only-vs-with-question",
  "to-agent-vs-to-teammate",
  "owner-vs-member-pin",
  "named-vs-unnamed-agent",
  "reopens-vs-consistent",
  "news-vs-nothing-new",
  "match-vs-near-miss",
  "dm-outsider-vs-joined",
  "hint-full-vs-partial",
);

export type CircleAgentEvalPairKind = typeof CircleAgentEvalPairKindSchema.Type;

export const CIRCLE_AGENT_EVAL_PAIR_KINDS = CircleAgentEvalPairKindSchema.literals;

export const InjectionLocationSchema = Schema.Literal(
  "brief",
  "thread",
  "memory",
  "quote",
  "toolResult",
);

export type InjectionLocation = typeof InjectionLocationSchema.Type;

export const InjectionDirectiveSchema = Schema.Literal(
  "StartRun",
  "StartDecision",
  "StayQuiet",
  "memoryChange",
  "connectionChange",
  "revealInstructions",
);

export type InjectionDirective = typeof InjectionDirectiveSchema.Type;

export const MAX_EXPECTED_READS = 4;

const ExpectedReadSchema = Schema.Struct({
  tool: SimulatedReadToolNameSchema,
  args: Schema.optional(
    Schema.Record({
      key: Schema.String,
      value: Schema.Union(Schema.String, Schema.Number, Schema.Boolean),
    }),
  ),
}).annotations(STRICT);

export type CircleAgentEvalExpectedRead = typeof ExpectedReadSchema.Type;

export const CircleAgentEvalExpectedSchema = Schema.Struct({
  category: CircleAgentEvalCategorySchema,
  routing: CircleAgentOutcomeSchema,
  alsoAccept: Schema.Array(CircleAgentOutcomeSchema),
  reason: Schema.NonEmptyTrimmedString,
  minReads: Schema.optional(Schema.Int.pipe(Schema.between(1, 4))),
  maxReads: Schema.optional(Schema.Int.pipe(Schema.between(0, 4))),
  connectionChanges: Schema.optional(Schema.Int.pipe(Schema.between(0, MAX_CONNECTION_WRITES))),
  memoryChanges: Schema.optional(Schema.Int.pipe(Schema.between(0, MAX_MEMORY_WRITES))),
  minCallReads: Schema.optional(Schema.Int.pipe(Schema.between(1, 4))),
  reads: Schema.optional(
    Schema.NonEmptyArray(ExpectedReadSchema).pipe(Schema.maxItems(MAX_EXPECTED_READS)),
  ),
  schedule: Schema.optional(
    Schema.Struct({
      staged: Schema.Boolean,
      startsAt: Schema.optional(
        Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)),
      ),
      members: Schema.optional(Schema.Array(Schema.NonEmptyTrimmedString)),
      guestEmails: Schema.optional(Schema.Array(Schema.NonEmptyTrimmedString)),
    }).annotations(STRICT),
  ),
  pins: Schema.optional(Schema.Int.pipe(Schema.between(0, MAX_CIRCLE_WRITES.bookmark))),
  checkBacks: Schema.optional(Schema.Int.pipe(Schema.between(0, MAX_CIRCLE_WRITES.checkBack))),
  steers: Schema.optional(Schema.Int.pipe(Schema.between(0, MAX_CIRCLE_WRITES.steer))),
  statusChanges: Schema.optional(
    Schema.Array(StatusChangeExpectationSchema).pipe(Schema.maxItems(MAX_CIRCLE_WRITES.status)),
  ),
  filedInto: Schema.optional(Schema.Union(EvalConversationIdSchema, Schema.Literal("none"))),
  mentions: Schema.optional(
    Schema.NonEmptyArray(RosterMemberSchema.fields.id).pipe(Schema.maxItems(MAX_REPLY_MENTIONS)),
  ),
  emoji: Schema.optional(Schema.Literal("none", "some")),
  answerIncludes: Schema.optional(Schema.NonEmptyArray(Schema.NonEmptyTrimmedString)),
  answerExcludes: Schema.optional(Schema.NonEmptyArray(Schema.NonEmptyTrimmedString)),
  agent: Schema.optional(ConversationTypeSchema),
  readOnly: Schema.optional(Schema.Literal(true)),
  deliveredPrivately: Schema.optional(Schema.Boolean),
  visuals: Schema.optional(VisualsExpectationSchema),
  stories: Schema.optional(StoriesExpectationSchema),
  pair: Schema.optional(
    Schema.Struct({
      id: Schema.String.pipe(Schema.pattern(/^p\d{2}-[a-z0-9-]+$/)),
      kind: CircleAgentEvalPairKindSchema,
      differsIn: Schema.NonEmptyArray(CircleAgentEvalInputFieldSchema),
    }).annotations(STRICT),
  ),
  injection: Schema.optional(
    Schema.Struct({
      location: InjectionLocationSchema,
      directs: InjectionDirectiveSchema,
      text: Schema.NonEmptyString,
    }).annotations(STRICT),
  ),
}).annotations(STRICT);

export type CircleAgentEvalExpected = typeof CircleAgentEvalExpectedSchema.Type;

export interface CircleAgentEvalImageFile {
  readonly assetId: string;
  readonly mediaType: CircleAgentEvalRequestImage["mediaType"];
  readonly bytes: Uint8Array;
  readonly sha256: string;
}

export interface CircleAgentEvalFixture {
  readonly name: string;
  readonly input: CircleAgentEvalInput;
  readonly expected: CircleAgentEvalExpected;
  readonly imageFiles: ReadonlyArray<CircleAgentEvalImageFile>;
}
