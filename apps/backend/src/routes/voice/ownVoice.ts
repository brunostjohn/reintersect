import type { OwnVoiceStatus } from "#api";
import { HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Voiceprints } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CurrentPaid } from "#middleware/index";
import { withVoiceInfrastructureErrors } from "./errors";

const OWN_VOICE_CACHE_CONTROL = "private, no-store";

export const getOwnVoice = Effect.gen(function* () {
  const { member, org } = yield* CurrentPaid;
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  yield* Effect.annotateCurrentSpan({ "member.id": member.id });

  const person = yield* db.person.findUnique({
    where: { memberId: member.id, organizationId: org.id },
    select: { id: true },
  });
  const current = yield* db.voiceprint.findFirst({
    where: { organizationId: org.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { model: true, modelVersion: true },
  });
  const samples = yield* Option.match(
    Option.all({ person: Option.fromNullable(person), version: Option.fromNullable(current) }),
    {
      onNone: () => Effect.succeed(0),
      onSome: ({ person: { id }, version }) =>
        voiceprints.countForPerson({ personId: id, ...version }),
    },
  );

  return HttpServerResponse.unsafeJson({ samples } satisfies typeof OwnVoiceStatus.Type, {
    headers: { "Cache-Control": OWN_VOICE_CACHE_CONTROL },
  });
}).pipe(Effect.withSpan("voice.getOwnVoice"), withVoiceInfrastructureErrors);
