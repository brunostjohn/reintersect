import { PrismaService } from "@reintersect/database";
import { Persons } from "@reintersect/effect/services";
import { Effect } from "effect";

interface MemberActorSource {
  readonly id: string;
  readonly createdAt: Date;
}

export const ensureMemberActor = Effect.fn("auth.ensureMemberActor")(function* (
  member: MemberActorSource,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("member.id", member.id);

  return yield* db.actor.upsert({
    where: { id: member.id },
    create: { id: member.id, kind: "member", memberId: member.id, createdAt: member.createdAt },
    update: {},
  });
});

export const ensureMemberIdentity = Effect.fn("auth.ensureMemberIdentity")(function* (
  member: MemberActorSource,
) {
  const persons = yield* Persons;

  yield* ensureMemberActor(member);
  yield* persons.ensureMemberPerson(member.id).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Couldn't give a new member their person", {
        memberId: member.id,
        error: error._tag,
      }),
    ),
  );
});
