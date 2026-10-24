import type { CircleScope, StructuringMessage } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";

export class StructuringActorMissingError extends Schema.TaggedError<StructuringActorMissingError>()(
  "StructuringActorMissingError",
  { organizationId: Schema.String },
) {}

export interface StructuringCtxOptions {
  readonly circle: Pick<CircleScope, "organizationId">;
  readonly targets: ReadonlyArray<StructuringMessage>;
}

export const structuringCtx = Effect.fn("circleChat.place.ctx")(function* ({
  circle,
  targets,
}: StructuringCtxOptions) {
  const db = yield* PrismaService;

  const author = Array.findFirst(targets, ({ member }) => member);

  if (Option.isSome(author)) {
    return { ...author.value, orgId: circle.organizationId };
  }

  const owner = yield* db.member
    .findFirst({
      where: { organizationId: circle.organizationId, role: "owner", deactivated: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, userId: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(owner, {
    onNone: () =>
      Effect.fail(new StructuringActorMissingError({ organizationId: circle.organizationId })),
    onSome: ({ id, userId }) =>
      Effect.succeed({ memberId: id, userId, orgId: circle.organizationId }),
  });
});
