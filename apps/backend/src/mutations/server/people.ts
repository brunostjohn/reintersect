import { BackgroundJobs } from "@reintersect/background-jobs";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService, Persons } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  CreateExternalPersonArgsSchema,
  ForgetVoiceArgsSchema,
  MergePersonsArgsSchema,
  peopleClientMutators,
  RenamePersonArgsSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect } from "effect";
import { scheduleForgetVoice, VOICE_IDENTITY_RETRY } from "#mutations/server/voiceSessions";
import { defineServerEffectMutator } from "#zero/effect/server";

export const peopleServerMutators = {
  createExternal: defineServerEffectMutator(
    CreateExternalPersonArgsSchema,
    Effect.fn("people.createExternal.server")(function* ({ args, ctx }) {
      const persons = yield* Persons;

      const { personId, created } = yield* peopleClientMutators.createExternal.effect({
        args,
        ctx,
      });

      yield* persons.suggestMerges(personId).pipe(
        defer,
        Effect.when(() => created),
      );
    }),
  ),
  rename: defineServerEffectMutator(
    RenamePersonArgsSchema,
    Effect.fn("people.rename.server")(function* ({ args: { personId, name, ...restArgs }, ctx }) {
      const persons = yield* Persons;

      const { changed } = yield* peopleClientMutators.rename.effect({
        args: { personId, name, ...restArgs },
        ctx,
      });

      yield* persons.suggestMerges(personId).pipe(
        defer,
        Effect.when(() => changed),
      );
    }),
  ),
  merge: defineServerEffectMutator(
    MergePersonsArgsSchema,
    Effect.fn("people.merge.server")(function* ({ args, ctx }) {
      const schedule = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      const { sourceId, targetId, reason } = yield* peopleClientMutators.merge.effect({
        args,
        ctx,
      });

      yield* defer(
        schedule("merge-persons", {
          payload: { organizationId: ctx.orgId, sourceId, targetId, mergedById: ctx.memberId },
          idempotencyKey: `merge:${sourceId}:${targetId}`,
          ...VOICE_IDENTITY_RETRY,
        }),
        analytics.sessionFromCtx(ctx).capture("person_merged", { reason }),
      );
    }),
  ),
  forgetVoice: defineServerEffectMutator(
    ForgetVoiceArgsSchema,
    Effect.fn("people.forgetVoice.server")(function* ({ args, ctx }) {
      const nowMs = yield* Clock.currentTimeMillis;

      const { personId, scope } = yield* peopleClientMutators.forgetVoice.effect({ args, ctx });

      yield* defer(
        scheduleForgetVoice({
          personId,
          requestedByMemberId: ctx.memberId,
          scope,
          requestId: createUlid(nowMs),
        }),
      );
    }),
  ),
};
