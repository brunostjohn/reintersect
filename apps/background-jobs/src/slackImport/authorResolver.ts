import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export interface PromotionAuthorSource {
  readonly id: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly matchedMemberId: string | null;
  readonly actorId: string | null;
}

const ensureMemberActor = Effect.fn("slackImport.ensureMemberActor")(function* (memberId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: memberId },
    select: { id: true, createdAt: true },
  });
  yield* db.actor.upsert({
    where: { id: member.id },
    create: { id: member.id, kind: "member", memberId: member.id, createdAt: member.createdAt },
    update: {},
  });

  return { authorId: member.id };
});

const ensureImportedActor = Effect.fn("slackImport.ensureImportedActor")(function* (
  person: PromotionAuthorSource,
) {
  const db = yield* PrismaService;

  const actor = yield* db.actor.create({
    data: { kind: "imported", displayName: person.displayName, avatarUrl: person.avatarUrl },
    select: { id: true },
  });
  const claimed = yield* db.slackImportPerson.updateMany({
    where: { id: person.id, actorId: null },
    data: { actorId: actor.id },
  });

  if (claimed.count > 0) return { authorId: actor.id };

  yield* db.actor.delete({ where: { id: actor.id } });
  const winner = yield* db.slackImportPerson.findUniqueOrThrow({
    where: { id: person.id },
    select: { actorId: true },
  });

  return { authorId: yield* Option.fromNullable(winner.actorId) };
});

export const resolvePromotionAuthor = Effect.fn("slackImport.resolvePromotionAuthor")(function* (
  person: PromotionAuthorSource,
) {
  yield* Effect.annotateCurrentSpan({ "slack_import.person_id": person.id });

  return yield* Option.match(Option.fromNullable(person.matchedMemberId), {
    onSome: ensureMemberActor,
    onNone: () =>
      Option.match(Option.fromNullable(person.actorId), {
        onSome: (authorId) => Effect.succeed({ authorId }),
        onNone: () => ensureImportedActor(person),
      }),
  });
});
