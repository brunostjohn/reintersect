import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export interface LoadMemberSubjectOptions {
  readonly memberId: string;
  readonly circleId?: string | null;
}

export const loadMemberSubject = Effect.fn("calls.loadMemberSubject")(function* ({
  memberId,
  circleId,
}: LoadMemberSubjectOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findUnique({ where: { id: memberId }, select: { userId: true, organizationId: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAll((error) =>
        Effect.logWarning("Loading the call analytics subject failed", { tag: error._tag }).pipe(
          Effect.as(Option.none()),
        ),
      ),
    );

  return Option.map(member, ({ userId, organizationId }) => ({
    memberId,
    userId,
    orgId: organizationId,
    circleId: circleId ?? undefined,
  }));
});
