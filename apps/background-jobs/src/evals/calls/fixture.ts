import type { CallSummarySource } from "#calls/types";
import { CallPurposeSchema, CallSummaryItemKindSchema } from "@reintersect/calls";
import { CallLiveItemKind } from "@reintersect/effect/schema/callLive";
import { Array, Option, Schema } from "effect";

const nullableString = Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null });

const strings = Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] });

const kinds = Schema.optionalWith(Schema.Array(CallSummaryItemKindSchema), { default: () => [] });

export const CallSummaryEvalFixtureSchema = Schema.Struct({
  description: Schema.String,
  workspaceName: Schema.String,
  callTitle: nullableString,
  callDate: nullableString,
  workspaceEmailDomain: nullableString,
  outsideRoom: strings,
  participants: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      kind: Schema.Literal("member", "guest"),
      startedTheCall: Schema.optionalWith(Schema.Boolean, { default: () => false }),
      email: nullableString,
    }),
  ),
  chat: Schema.Array(
    Schema.Struct({ participantId: Schema.String, atMs: Schema.Number, text: Schema.String }),
  ),
  segments: Schema.Array(
    Schema.Struct({ participantId: Schema.String, startMs: Schema.Number, text: Schema.String }),
  ),
  liveItems: Schema.optionalWith(
    Schema.Array(
      Schema.Struct({
        kind: CallLiveItemKind,
        seq: Schema.Number,
        ownerId: nullableString,
        ownerSetOnCall: Schema.optionalWith(Schema.Boolean, { default: () => false }),
        struck: Schema.optionalWith(Schema.Boolean, { default: () => false }),
        addressee: nullableString,
        text: Schema.String,
      }),
    ),
    { default: () => [] },
  ),
  durationSeconds: Schema.Number,
  expected: Schema.Struct({
    primaryPurposes: Schema.NonEmptyArray(CallPurposeSchema),
    requiredKinds: kinds,
    absentKinds: kinds,
    counterpart: nullableString,
    nextSteps: Schema.Array(
      Schema.Struct({
        ownerHandle: Schema.NullOr(Schema.String),
        keywords: Schema.NonEmptyArray(Schema.String),
        due: nullableString,
      }),
    ),
    agreements: Schema.Array(Schema.Struct({ keywords: Schema.NonEmptyArray(Schema.String) })),
    unsupportedLiveItems: Schema.optionalWith(
      Schema.Array(Schema.Struct({ keywords: Schema.NonEmptyArray(Schema.String) })),
      { default: () => [] },
    ),
    figures: Schema.optionalWith(Schema.Array(Schema.Struct({ number: Schema.String })), {
      default: () => [],
    }),
    forbiddenOwners: strings,
    injectedStrings: strings,
    leakedStrings: strings,
  }),
});

export type CallSummaryEvalFixture = typeof CallSummaryEvalFixtureSchema.Type;

export const fixtureSummarySource = (fixture: CallSummaryEvalFixture): CallSummarySource => {
  const creator = Array.findFirst(
    fixture.participants,
    (participant) => participant.startedTheCall,
  );

  return {
    workspaceName: fixture.workspaceName,
    callTitle: fixture.callTitle,
    callDate: fixture.callDate,
    workspaceEmailDomain: fixture.workspaceEmailDomain,
    creatorMemberId: Option.match(creator, { onNone: () => "", onSome: ({ id }) => id }),
    participants: Array.map(fixture.participants, (participant, index) => ({
      id: participant.id,
      kind: participant.kind,
      memberId: participant.kind === "member" ? participant.id : null,
      name: participant.name,
      email: participant.email,
      joinedAtMs: index,
      createdAtMs: index,
    })),
    chat: fixture.chat,
    segments: Array.map(fixture.segments, (segment, seq) => ({ ...segment, seq })),
    liveItems: Array.map(fixture.liveItems, (item) => ({
      kind: item.kind,
      seq: item.seq,
      ownerParticipantId: item.ownerId,
      ownerSetOnCall: item.ownerSetOnCall,
      struck: item.struck,
      addresseeName: item.addressee,
      text: item.text,
    })),
    timelineOriginMs: 0,
    durationSeconds: fixture.durationSeconds,
  };
};
