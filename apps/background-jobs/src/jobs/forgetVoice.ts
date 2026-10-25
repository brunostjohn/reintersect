import { PrismaService } from "@reintersect/database";
import { AnalyticsService, Voiceprints } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { ForgetVoiceDefinition } from "#jobDefinitions/forgetVoice";
import { implementJob } from "#lib/jobs/index";

export const ForgetVoice = implementJob(ForgetVoiceDefinition, {
  run: Effect.fn("jobs.forgetVoice")(function* ({ personId, requestedByMemberId, scope }) {
    const db = yield* PrismaService;
    const voiceprints = yield* Voiceprints;
    const analytics = yield* AnalyticsService;

    yield* Effect.annotateCurrentSpan({ "person.id": personId, "voice.forget_scope": scope });

    const deleted = yield* voiceprints.deleteForPerson(personId);
    const requester = yield* db.member
      .findUnique({
        where: { id: requestedByMemberId },
        select: { organizationId: true, userId: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    yield* Effect.annotateCurrentSpan({ "voiceprints.deleted": deleted });
    yield* Effect.transposeMapOption(requester, ({ organizationId, userId }) =>
      analytics
        .forSubject({ userId, orgId: organizationId, memberId: requestedByMemberId })
        .capture("voice_forgotten", { scope }),
    );
  }),
  onFinalFailure: ({ personId, requestedByMemberId, scope }) =>
    Effect.logError("Gave up forgetting a voice", { personId, requestedByMemberId, scope }),
});
