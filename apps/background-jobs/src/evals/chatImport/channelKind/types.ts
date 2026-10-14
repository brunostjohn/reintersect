import type { ChatImportChannelKind, ChatImportProviderLabel } from "@reintersect/chat-import";
import type { ShapeMessage } from "@reintersect/chat-import/channelKind";
import { Schema } from "effect";

export const CHANNEL_KIND_LABELS = ["chat", "posts"] as const;

export type ChannelKindLabel = (typeof CHANNEL_KIND_LABELS)[number];

export interface FixtureChannel {
  readonly name: string;
  readonly purpose: string;
  readonly providerKind: ChatImportChannelKind;
  readonly memberCount: number | null;
  readonly postingRestricted: boolean | null;
  readonly expected: ChannelKindLabel;
  readonly hard: boolean;
  readonly why: string;
  readonly messages: ReadonlyArray<ShapeMessage>;
}

export interface FixtureWorkspace {
  readonly id: string;
  readonly providerLabel: ChatImportProviderLabel;
  readonly channels: ReadonlyArray<FixtureChannel>;
}

export const ChannelKindSourceSchema = Schema.Literal(
  "provider",
  "metadata",
  "shape",
  "name",
  "model",
  "fallback",
);

export const ChannelResultSchema = Schema.Struct({
  id: Schema.String,
  expected: Schema.Literal(...CHANNEL_KIND_LABELS),
  hard: Schema.Boolean,
  asked: Schema.Boolean,
  answered: Schema.Boolean,
  kind: Schema.Literal(...CHANNEL_KIND_LABELS),
  source: ChannelKindSourceSchema,
});

export type ChannelResult = typeof ChannelResultSchema.Type;

export const ChannelKindRunSchema = Schema.Struct({
  run: Schema.Number,
  costUsd: Schema.NullOr(Schema.Number),
  channels: Schema.Array(ChannelResultSchema),
});

export type ChannelKindRun = typeof ChannelKindRunSchema.Type;

export const ChannelKindArtifactSchema = Schema.Struct({
  mode: Schema.Literal("chat-import-channel-kind-run"),
  createdAt: Schema.String,
  identity: Schema.Struct({
    corpusVersion: Schema.String,
    promptVersion: Schema.String,
    model: Schema.String,
    reasoning: Schema.String,
    runs: Schema.Number,
    channels: Schema.Number,
  }),
  results: Schema.Array(ChannelKindRunSchema),
});

export type ChannelKindArtifact = typeof ChannelKindArtifactSchema.Type;

export interface ChannelKindRunFlags {
  readonly runs: number;
  readonly model: string | null;
  readonly out: string | null;
}

export type ChannelKindCommand =
  | { readonly _tag: "validate" }
  | { readonly _tag: "run"; readonly flags: ChannelKindRunFlags };
