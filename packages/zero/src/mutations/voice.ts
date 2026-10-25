import type { TableSchema, VoiceResolution } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Cause, Clock, Effect, Match, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { readableVoiceMemo } from "#helpers/voiceMemo";
import { lockCallParticipantRow, lockVoiceMemoSpeakerRow } from "#mutations/locking";
import { choosePerson, PersonChoiceSchema, requireActiveMember } from "#mutations/people";
import { visibleCall } from "#queries/calls";
import { schema } from "#schema";

export const VoiceTargetSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("callParticipant"),
    callId: Schema.String,
    participantId: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("memoSpeaker"),
    memoId: Schema.String,
    speakerId: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("callGuest"),
    callId: Schema.String,
    participantId: Schema.String,
  }),
);
export type VoiceTarget = typeof VoiceTargetSchema.Type;

export const LabelSpeakerArgsSchema = Schema.Struct({
  target: VoiceTargetSchema,
  person: PersonChoiceSchema,
});
export type LabelSpeakerArgs = typeof LabelSpeakerArgsSchema.Type;

export const RetryTranscriptionArgsSchema = Schema.Struct({ memoId: Schema.String });
export type RetryTranscriptionArgs = typeof RetryTranscriptionArgsSchema.Type;

export const ResetOwnVoiceArgsSchema = Schema.Struct({});

export const VOICE_ALREADY_NAMED_ENTITY = "voiceLabel";

const GUEST_ONLY_MESSAGE = "Only a guest can be named this way";

const GUEST_LINKED_MESSAGE = "This guest is already linked to a person";

const SETTLED_RESOLUTIONS: ReadonlyArray<VoiceResolution> = ["labeled", "confirmed"];

export interface VoiceSession {
  readonly kind: "call" | "memo";
  readonly id: string;
  readonly teamId: string | null;
  readonly endedAtMs: number | null;
  readonly speakerRevision: number;
}

interface LoadedVoice {
  readonly settled: boolean;
  readonly session: VoiceSession;
}

interface LoadVoiceOptions {
  readonly ctx: SessionCtx;
  readonly target: VoiceTarget;
}

interface CallSpeakerOptions {
  readonly ctx: SessionCtx;
  readonly callId: string;
  readonly participantId: string;
}

interface MemoSpeakerOptions {
  readonly ctx: SessionCtx;
  readonly memoId: string;
  readonly speakerId: string;
}

const isSettled = (resolution: VoiceResolution | null) =>
  Array.some(SETTLED_RESOLUTIONS, (settled) => settled === resolution);

const lockedSpeakerRevision = Effect.fn("voice.lockedSpeakerRevision")(function* ({
  kind,
  id,
}: Pick<VoiceSession, "kind" | "id">) {
  const tx = yield* TransactionService;

  const table: TableSchema = kind === "call" ? schema.tables.call : schema.tables.voiceMemo;

  yield* tx.lockForUpdate({ table: table.serverName ?? table.name, id });

  const session = yield* kind === "call"
    ? tx.run(builder.call.where("id", "=", id).one())
    : tx.run(builder.voiceMemo.where("id", "=", id).one());

  return yield* Option.map(Option.fromNullable(session), ({ speakerRevision }) => speakerRevision);
});

const loadCallSpeaker = Effect.fn("voice.loadCallSpeaker")(function* ({
  ctx,
  callId,
  participantId,
}: CallSpeakerOptions) {
  const tx = yield* TransactionService;

  yield* lockCallParticipantRow(participantId);

  const participant = yield* tx
    .run(
      builder.callParticipant
        .where("id", "=", participantId)
        .where("callId", "=", callId)
        .whereExists("call", visibleCall(ctx))
        .related("call")
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const call = yield* Option.fromNullable(participant.call);
  const speakerRevision = yield* lockedSpeakerRevision({ kind: "call", id: call.id });

  return {
    participant,
    session: {
      kind: "call",
      id: call.id,
      teamId: call.teamId,
      endedAtMs: call.endedAt,
      speakerRevision,
    } satisfies VoiceSession,
  };
});

const loadCallVoice = Effect.fn("voice.loadCallVoice")(function* (options: CallSpeakerOptions) {
  const { participant, session } = yield* loadCallSpeaker(options);

  if (participant.kind !== "voice") return yield* new Cause.NoSuchElementException();

  return { settled: isSettled(participant.voiceResolution), session } satisfies LoadedVoice;
});

const loadCallGuest = Effect.fn("voice.loadCallGuest")(function* (options: CallSpeakerOptions) {
  const { participant, session } = yield* loadCallSpeaker(options);

  if (participant.kind !== "guest") {
    return yield* new NotAllowedException({ message: GUEST_ONLY_MESSAGE });
  }

  const labeled = participant.voiceLabeledAt !== null;

  if (
    participant.emailVerifiedAt !== null ||
    participant.enrollsVoice ||
    (participant.personId !== null && !labeled)
  ) {
    return yield* new NotAllowedException({ message: GUEST_LINKED_MESSAGE });
  }

  return { settled: participant.personId !== null, session } satisfies LoadedVoice;
});

const loadMemoVoice = Effect.fn("voice.loadMemoVoice")(function* ({
  ctx,
  memoId,
  speakerId,
}: MemoSpeakerOptions) {
  const tx = yield* TransactionService;

  yield* lockVoiceMemoSpeakerRow(speakerId);

  const speaker = yield* tx
    .run(
      builder.voiceMemoSpeaker
        .where("id", "=", speakerId)
        .where("memoId", "=", memoId)
        .whereExists("memo", readableVoiceMemo(ctx))
        .related("memo")
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
  const memo = yield* Option.fromNullable(speaker.memo);

  if (memo.senderMemberId !== ctx.memberId) {
    return yield* new NotAllowedException({
      message: "Only the sender can name the voices in a voice memo",
    });
  }

  const speakerRevision = yield* lockedSpeakerRevision({ kind: "memo", id: memo.id });

  return {
    settled: isSettled(speaker.resolution),
    session: {
      kind: "memo",
      id: memo.id,
      teamId: memo.teamId,
      endedAtMs: memo.createdAt,
      speakerRevision,
    },
  } satisfies LoadedVoice;
});

const loadVoice = ({ ctx, target }: LoadVoiceOptions) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      callParticipant: ({ callId, participantId }) => loadCallVoice({ ctx, callId, participantId }),
      callGuest: ({ callId, participantId }) => loadCallGuest({ ctx, callId, participantId }),
      memoSpeaker: ({ memoId, speakerId }) => loadMemoVoice({ ctx, memoId, speakerId }),
    }),
  );

const bumpSpeakerRevision = Effect.fn("voice.bumpSpeakerRevision")(function* (
  session: VoiceSession,
) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const speakerRevision = session.speakerRevision + 1;

  yield* session.kind === "call"
    ? tx.mutate.call.update({ id: session.id, speakerRevision, updatedAt: now })
    : tx.mutate.voiceMemo.update({ id: session.id, speakerRevision, updatedAt: now });

  return { ...session, speakerRevision };
});

interface WriteLabelOptions {
  readonly ctx: SessionCtx;
  readonly target: VoiceTarget;
  readonly person: { readonly id: string; readonly memberId: string | null };
}

const writeLabel = Effect.fn("voice.writeLabel")(function* ({
  ctx,
  target,
  person,
}: WriteLabelOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const personId = person.id;
  const labeled = { voiceLabeledById: ctx.memberId, voiceLabeledAt: now };

  yield* Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      callParticipant: ({ participantId }) =>
        tx.mutate.callParticipant.update({
          id: participantId,
          personId,
          memberId: person.memberId,
          voiceResolution: "labeled",
          ...labeled,
        }),
      callGuest: ({ participantId }) =>
        tx.mutate.callParticipant.update({ id: participantId, personId, ...labeled }),
      memoSpeaker: ({ speakerId }) =>
        tx.mutate.voiceMemoSpeaker.update({
          id: speakerId,
          personId,
          resolution: "labeled",
          labeledById: ctx.memberId,
          labeledAt: now,
        }),
    }),
  );
});

interface ApplyLabelOptions {
  readonly args: LabelSpeakerArgs;
  readonly ctx: SessionCtx;
  readonly firstAnswerWins: boolean;
}

const applyLabel = Effect.fn("voice.applyLabel")(function* ({
  args: { target, person },
  ctx,
  firstAnswerWins,
}: ApplyLabelOptions) {
  yield* requireActiveMember(ctx);

  const voice = yield* loadVoice({ ctx, target });

  if (firstAnswerWins && voice.settled) {
    return yield* new AlreadyExistsException({
      message: "Someone already named this voice",
      entityName: VOICE_ALREADY_NAMED_ENTITY,
    });
  }

  const chosen = yield* choosePerson({ ctx, choice: person });

  yield* writeLabel({ ctx, target, person: chosen.person });

  const session = yield* bumpSpeakerRevision(voice.session);

  return { session, personId: chosen.person.id, created: chosen.created };
});

export const voiceClientMutators = {
  labelSpeaker: defineEffectMutator(
    LabelSpeakerArgsSchema,
    Effect.fn("voice.labelSpeaker.client")(function* ({ args, ctx }) {
      return yield* applyLabel({ args, ctx, firstAnswerWins: true });
    }),
  ),
  relabelSpeaker: defineEffectMutator(
    LabelSpeakerArgsSchema,
    Effect.fn("voice.relabelSpeaker.client")(function* ({ args, ctx }) {
      return yield* applyLabel({ args, ctx, firstAnswerWins: false });
    }),
  ),
  retryTranscription: defineEffectMutator(
    RetryTranscriptionArgsSchema,
    Effect.fn("voice.retryTranscription.client")(function* ({ args: { memoId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);

      const memo = yield* tx
        .run(
          readableVoiceMemo(ctx)(builder.voiceMemo.where("id", "=", memoId))
            .where("senderMemberId", "=", ctx.memberId)
            .where("status", "=", "failed")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const attempt = memo.attempt + 1;

      yield* tx.mutate.voiceMemo.update({
        id: memo.id,
        status: "pending",
        failure: null,
        attempt,
        updatedAt: now,
      });

      return { memoId: memo.id, attempt };
    }),
  ),
  resetOwnVoice: defineEffectMutator(
    ResetOwnVoiceArgsSchema,
    Effect.fn("voice.resetOwnVoice.client")(function* ({ ctx }) {
      yield* requireActiveMember(ctx);
    }),
  ),
};
