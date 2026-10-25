import { PrismaService } from "@reintersect/database";
import { Voiceprints } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { ForgetRemovedMemberVoiceDefinition } from "#jobDefinitions/forgetRemovedMemberVoice";
import { implementJob } from "#lib/jobs/index";

export const ForgetRemovedMemberVoice = implementJob(ForgetRemovedMemberVoiceDefinition, {
  run: Effect.fn("jobs.forgetRemovedMemberVoice")(function* ({ memberId }) {
    const db = yield* PrismaService;
    const voiceprints = yield* Voiceprints;

    yield* Effect.annotateCurrentSpan({ "member.id": memberId });

    const person = yield* db.person
      .findFirst({
        where: { memberId, member: { deactivated: true } },
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));
    const deleted = yield* Effect.transposeMapOption(person, ({ id }) =>
      voiceprints.deleteForPerson(id),
    );

    yield* Effect.annotateCurrentSpan({
      "voiceprints.deleted": Option.getOrElse(deleted, () => 0),
    });
  }),
});
