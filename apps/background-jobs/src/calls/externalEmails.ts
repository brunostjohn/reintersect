import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Match, Option, pipe, String } from "effect";
import { normalizedEmail } from "#calls/counterparts/plan";

export const EXTERNAL_EMAIL_ACTOR_SELECT = {
  id: true,
  externalUserId: true,
  private: { select: { externalEmail: true } },
  sourcePeer: { select: { kind: true } },
} satisfies Prisma.ActorSelect;

export type ExternalEmailActor = Prisma.ActorGetPayload<{
  select: typeof EXTERNAL_EMAIL_ACTOR_SELECT;
}>;

const connectedMemberId = ({ externalUserId, sourcePeer }: ExternalEmailActor) =>
  Option.fromNullable(externalUserId).pipe(Option.filter(() => sourcePeer?.kind === "reintersect"));

export const externalActorEmails = Effect.fn("calls.externalActorEmails")(function* (
  actors: ReadonlyArray<ExternalEmailActor>,
) {
  const db = yield* PrismaService;

  const memberIds = pipe(actors, Array.filterMap(connectedMemberId), Array.dedupe);
  const members =
    memberIds.length === 0
      ? []
      : yield* db.member.findMany({
          where: { id: { in: memberIds } },
          select: { id: true, user: { select: { email: true } } },
        });
  const memberEmails = HashMap.fromIterable(
    Array.map(members, ({ id, user }) => [id, user.email] as const),
  );
  const emailOf = (actor: ExternalEmailActor) =>
    Option.flatMap(Option.fromNullable(actor.sourcePeer), ({ kind }) =>
      Match.value(kind).pipe(
        Match.when("reintersect", () =>
          Option.flatMap(connectedMemberId(actor), (id) => HashMap.get(memberEmails, id)),
        ),
        Match.whenOr("slack", "discord", () => Option.fromNullable(actor.private?.externalEmail)),
        Match.exhaustive,
      ),
    );

  yield* Effect.annotateCurrentSpan({
    "calls.external_emails.actors": actors.length,
    "calls.external_emails.members": members.length,
  });

  return HashMap.fromIterable(
    Array.filterMap(actors, (actor) =>
      pipe(
        emailOf(actor),
        Option.map(normalizedEmail),
        Option.filter(String.isNonEmpty),
        Option.map((email) => [actor.id, email] as const),
      ),
    ),
  );
});

export const externalActorEmail = Effect.fn("calls.externalActorEmail")(function* (
  actor: ExternalEmailActor | null,
) {
  if (actor === null) return Option.none<string>();

  const emails = yield* externalActorEmails([actor]);

  return HashMap.get(emails, actor.id);
});
