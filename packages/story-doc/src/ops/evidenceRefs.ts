import type { Node } from "@tiptap/pm/model";
import type { PurgeEvidenceRef, PurgeEvidenceRefKind } from "./schema.ts";
import { parseReintersectCallRef } from "@reintersect/effect/schema";
import {
  type ReintersectReferenceKind,
  ReintersectReferenceKindSchema,
} from "@reintersect/effect/schema/connectorResources";
import {
  type ProvenanceMessageSourceKind,
  ProvenanceMessageSourceKindSchema,
} from "@reintersect/tiptap/isomorphic";
import { MessageRunSourceSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Match, Option, Schema } from "effect";

const MessageSourceSchema = Schema.Struct({
  kind: ProvenanceMessageSourceKindSchema,
  ref: Schema.NonEmptyString,
});

const ResourceSourceSchema = Schema.Struct({
  kind: Schema.Literal("resource"),
  provider: Schema.String,
  ref: Schema.String,
  via: Schema.optional(Schema.NullOr(MessageSourceSchema)),
});

const CitedSourceSchema = Schema.Union(MessageSourceSchema, ResourceSourceSchema);

const QuoteSourceSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("post", "reply", "call", "callSummary"),
    id: Schema.NonEmptyString,
  }),
  Schema.Struct({ kind: Schema.Literal("callMessage"), callId: Schema.NonEmptyString }),
);

const ReintersectReferenceSchema = Schema.Struct({
  provider: Schema.Literal("reintersect"),
  identifier: Schema.TemplateLiteralParser(
    ReintersectReferenceKindSchema,
    ":",
    Schema.NonEmptyString,
  ),
});

const SourcesSchema = Schema.Array(Schema.Unknown);

const RunMessageIdsSchema = Schema.Array(Schema.NonEmptyString);

const MESSAGE_REF_KINDS = {
  post: "conversation",
  reply: "chatMessage",
  resolution_note: "decision",
  chat_message: "chatMessage",
  dm_message: "dmMessage",
  decision: "decision",
  agent_message: "agentMessage",
  coding_session: "codingSession",
} as const satisfies Record<ProvenanceMessageSourceKind, PurgeEvidenceRefKind>;

const QUOTE_REF_KINDS = {
  post: "conversation",
  reply: "chatMessage",
  call: "call",
  callSummary: "call",
} as const satisfies Record<
  Exclude<(typeof QuoteSourceSchema.Type)["kind"], "callMessage">,
  PurgeEvidenceRefKind
>;

const REFERENCE_REF_KINDS = {
  post: "conversation",
  message: "chatMessage",
  decision: "decision",
  agent: "agentChat",
  call: "call",
  story: null,
  person: null,
  circle: null,
} as const satisfies Record<ReintersectReferenceKind, PurgeEvidenceRefKind | null>;

export const evidenceRef = (kind: PurgeEvidenceRefKind, id: string): PurgeEvidenceRef => ({
  kind,
  id,
});

const messageRef = ({ kind, ref }: typeof MessageSourceSchema.Type) =>
  evidenceRef(MESSAGE_REF_KINDS[kind], ref);

export const sourceEvidenceRefs = (source: unknown) =>
  Option.match(Schema.decodeUnknownOption(CitedSourceSchema)(source), {
    onNone: () => Array.empty<PurgeEvidenceRef>(),
    onSome: (cited) =>
      cited.kind === "resource"
        ? [
            ...Option.toArray(
              Option.map(
                Option.filter(
                  parseReintersectCallRef(cited.ref),
                  () => cited.provider === "reintersect",
                ),
                (callId) => evidenceRef("call", callId),
              ),
            ),
            ...Option.toArray(Option.map(Option.fromNullable(cited.via), messageRef)),
          ]
        : [messageRef(cited)],
  });

export const sourcesEvidenceRefs = (sources: unknown) =>
  Array.flatMap(
    Option.getOrElse(Schema.decodeUnknownOption(SourcesSchema)(sources), () =>
      Array.empty<unknown>(),
    ),
    sourceEvidenceRefs,
  );

export const runMessageKind = (source: typeof MessageRunSourceSchema.Type) =>
  Match.value(source).pipe(
    Match.when({ kind: "circle" }, () => "chatMessage" as const),
    Match.when({ kind: "dm" }, () => "dmMessage" as const),
    Match.when({ kind: "agentChat" }, () => "agentMessage" as const),
    Match.exhaustive,
  );

export const runEvidenceRefs = (run: Node) => {
  const messageIds = Option.getOrElse(
    Schema.decodeUnknownOption(RunMessageIdsSchema)(run.attrs.messageIds),
    () => Array.empty<string>(),
  );

  return Option.match(Schema.decodeUnknownOption(MessageRunSourceSchema)(run.attrs.source), {
    onNone: () => Array.empty<PurgeEvidenceRef>(),
    onSome: (source) => [
      ...(source.kind === "agentChat" ? [evidenceRef("agentChat", source.conversationId)] : []),
      ...Array.map(messageIds, (id) => evidenceRef(runMessageKind(source), id)),
    ],
  });
};

export const quoteEvidenceRef = (quote: Node) =>
  Option.map(Schema.decodeUnknownOption(QuoteSourceSchema)(quote.attrs.source), (quoted) =>
    quoted.kind === "callMessage"
      ? evidenceRef("call", quoted.callId)
      : evidenceRef(QUOTE_REF_KINDS[quoted.kind], quoted.id),
  );

export const referenceEvidenceRef = (reference: Node) =>
  Option.flatMap(
    Schema.decodeUnknownOption(ReintersectReferenceSchema)(reference.attrs),
    ({ identifier: [kind, , id] }) =>
      Option.map(Option.fromNullable(REFERENCE_REF_KINDS[kind]), (refKind) =>
        evidenceRef(refKind, id),
      ),
  );
