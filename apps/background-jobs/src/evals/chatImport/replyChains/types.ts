import type { ChainChannelKind } from "#chatImport/replyChains/types";
import { Schema } from "effect";

export const REPLY_CHAIN_CATEGORIES = [
  "questionAnswer",
  "troubleshooting",
  "planning",
  "decision",
  "linkDiscussion",
  "codeHelp",
  "moderation",
  "banter",
  "memes",
  "shortReactions",
  "reactionChain",
  "greetings",
  "copypasta",
  "trashTalk",
  "quip",
  "banterTurnsSubstantive",
  "idkAnswer",
  "selfReplies",
  "nonEnglish",
  "veryLong",
  "linksOrFilesOnly",
  "threadAttachment",
] as const;

export type ReplyChainCategory = (typeof REPLY_CHAIN_CATEGORIES)[number];

export interface CaseMessage {
  readonly by: number;
  readonly text: string;
  readonly to: number | "starter" | null;
  readonly files: number;
}

export interface CaseChannel {
  readonly name: string;
  readonly kind: ChainChannelKind;
  readonly category: string | null;
}

export interface ReplyChainCase {
  readonly id: string;
  readonly category: ReplyChainCategory;
  readonly promote: boolean;
  readonly hard: boolean;
  readonly channel: CaseChannel;
  readonly starter: CaseMessage | null;
  readonly messages: ReadonlyArray<CaseMessage>;
}

export const ReplyChainThresholdsSchema = Schema.Struct({
  conversationMin: Schema.Number,
  smallTalkMax: Schema.Number,
  substanceMin: Schema.Number,
});

export const CaseAnswersSchema = Schema.Struct({
  conversation: Schema.Number,
  smallTalk: Schema.Number,
  substance: Schema.Number,
});

export const CaseResultSchema = Schema.Struct({
  id: Schema.String,
  category: Schema.Literal(...REPLY_CHAIN_CATEGORIES),
  promote: Schema.Boolean,
  hard: Schema.Boolean,
  answers: Schema.NullOr(CaseAnswersSchema),
  failure: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  inputTokens: Schema.Number,
  latencyMs: Schema.Number,
});

export type CaseResult = typeof CaseResultSchema.Type;

export const RunResultSchema = Schema.Struct({
  run: Schema.Number,
  cases: Schema.Array(CaseResultSchema),
});

export type RunResult = typeof RunResultSchema.Type;

export const RunIdentitySchema = Schema.Struct({
  corpusVersion: Schema.String,
  questionsVersion: Schema.String,
  model: Schema.String,
  runs: Schema.Number,
  seed: Schema.Number,
  cases: Schema.Number,
  thresholds: ReplyChainThresholdsSchema,
});

export type RunIdentity = typeof RunIdentitySchema.Type;

export const ReplyChainArtifactSchema = Schema.Struct({
  mode: Schema.Literal("chat-import-reply-chains-run"),
  createdAt: Schema.String,
  identity: RunIdentitySchema,
  results: Schema.Array(RunResultSchema),
});

export type ReplyChainArtifact = typeof ReplyChainArtifactSchema.Type;

export type ThresholdFlags = Pick<RunFlags, "conversationMin" | "smallTalkMax" | "substanceMin">;

export type ReplyChainsCommand =
  | { readonly _tag: "run"; readonly flags: RunFlags }
  | { readonly _tag: "rescore"; readonly path: string; readonly flags: ThresholdFlags }
  | { readonly _tag: "compare"; readonly baseline: string; readonly candidate: string };

export interface RunFlags {
  readonly runs: number;
  readonly seed: number;
  readonly model: string | null;
  readonly offline: boolean;
  readonly out: string | null;
  readonly conversationMin: number | null;
  readonly smallTalkMax: number | null;
  readonly substanceMin: number | null;
}
