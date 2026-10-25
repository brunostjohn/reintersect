import type { SessionCtx } from "@reintersect/zero/helpers";
import {
  BackgroundJobs,
  TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
  transcribeVoiceMemoKey,
} from "@reintersect/background-jobs";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService, Persons } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  LabelSpeakerArgsSchema,
  ResetOwnVoiceArgsSchema,
  RetryTranscriptionArgsSchema,
  type VoiceSession,
  type VoiceTarget,
  voiceClientMutators,
} from "@reintersect/zero/mutations";
import { Clock, Duration, Effect, Match, Option } from "effect";
import {
  scheduleForgetVoice,
  scheduleReattribution,
  VOICE_IDENTITY_RETRY,
} from "#mutations/server/voiceSessions";
import { defineServerEffectMutator } from "#zero/effect/server";

interface LabelOutcome {
  readonly session: VoiceSession;
  readonly personId: string;
  readonly created: boolean;
}

interface LearnedVoice {
  readonly ownerId: string;
  readonly owner: { readonly callParticipantId: string } | { readonly memoSpeakerId: string };
}

interface AfterLabelOptions {
  readonly ctx: SessionCtx;
  readonly target: VoiceTarget;
  readonly outcome: LabelOutcome;
  readonly relabel: boolean;
}

const minutesSince = (endedAtMs: number | null, nowMs: number) =>
  Option.match(Option.fromNullable(endedAtMs), {
    onNone: () => null,
    onSome: (endedAt) =>
      Math.floor(Math.max(0, nowMs - endedAt) / Duration.toMillis(Duration.minutes(1))),
  });

const afterLabel = Effect.fn("voice.afterLabel.server")(function* ({
  ctx,
  target,
  outcome,
  relabel,
}: AfterLabelOptions) {
  const schedule = yield* BackgroundJobs;
  const analytics = yield* AnalyticsService;
  const now = yield* Clock.currentTimeMillis;

  const session = analytics.sessionFromCtx(ctx, {
    circleId: outcome.session.teamId ?? undefined,
  });
  const learned = Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      callParticipant: ({ participantId }) =>
        Option.some<LearnedVoice>({
          ownerId: participantId,
          owner: { callParticipantId: participantId },
        }),
      memoSpeaker: ({ speakerId }) =>
        Option.some<LearnedVoice>({ ownerId: speakerId, owner: { memoSpeakerId: speakerId } }),
      callGuest: () => Option.none<LearnedVoice>(),
    }),
  );

  yield* defer(
    scheduleReattribution(outcome.session),
    Effect.transposeMapOption(learned, ({ ownerId, owner }) =>
      schedule("learn-labeled-voice", {
        payload: { organizationId: ctx.orgId, personId: outcome.personId, owner },
        idempotencyKey: `learn:${ownerId}:${outcome.session.speakerRevision}`,
        ...VOICE_IDENTITY_RETRY,
      }),
    ),
    session.capture("voice_speaker_labeled", {
      source: outcome.session.kind,
      speaker: target.kind === "callGuest" ? "guest" : "voice",
      person: outcome.created ? "new" : "existing",
      relabel,
      minutes_since_end: minutesSince(outcome.session.endedAtMs, now),
    }),
  );
});

export const voiceServerMutators = {
  labelSpeaker: defineServerEffectMutator(
    LabelSpeakerArgsSchema,
    Effect.fn("voice.labelSpeaker.server")(function* ({
      args: { target, person, ...restArgs },
      ctx,
    }) {
      const outcome = yield* voiceClientMutators.labelSpeaker.effect({
        args: { target, person, ...restArgs },
        ctx,
      });

      yield* afterLabel({ ctx, target, outcome, relabel: false });
    }),
  ),
  relabelSpeaker: defineServerEffectMutator(
    LabelSpeakerArgsSchema,
    Effect.fn("voice.relabelSpeaker.server")(function* ({
      args: { target, person, ...restArgs },
      ctx,
    }) {
      const outcome = yield* voiceClientMutators.relabelSpeaker.effect({
        args: { target, person, ...restArgs },
        ctx,
      });

      yield* afterLabel({ ctx, target, outcome, relabel: true });
    }),
  ),
  retryTranscription: defineServerEffectMutator(
    RetryTranscriptionArgsSchema,
    Effect.fn("voice.retryTranscription.server")(function* ({ args, ctx }) {
      const schedule = yield* BackgroundJobs;

      const { memoId, attempt } = yield* voiceClientMutators.retryTranscription.effect({
        args,
        ctx,
      });

      yield* Effect.annotateCurrentSpan({ "voice_memo.id": memoId, "voice_memo.attempt": attempt });
      yield* defer(
        schedule("transcribe-voice-memo", {
          payload: { memoId },
          idempotencyKey: transcribeVoiceMemoKey(memoId, attempt),
          ...TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
        }),
      );
    }),
  ),
  resetOwnVoice: defineServerEffectMutator(
    ResetOwnVoiceArgsSchema,
    Effect.fn("voice.resetOwnVoice.server")(function* ({ args, ctx }) {
      const persons = yield* Persons;
      const nowMs = yield* Clock.currentTimeMillis;

      yield* voiceClientMutators.resetOwnVoice.effect({ args, ctx });

      const person = yield* persons.ensureMemberPerson(ctx.memberId);

      yield* defer(
        scheduleForgetVoice({
          personId: person.id,
          requestedByMemberId: ctx.memberId,
          scope: "self",
          requestId: createUlid(nowMs),
        }),
      );
    }),
  ),
};
