import { PrismaService } from "@reintersect/database";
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
