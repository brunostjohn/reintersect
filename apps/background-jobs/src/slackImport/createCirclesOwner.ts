import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";

export class SlackCircleOwnerMissingError extends Schema.TaggedError<SlackCircleOwnerMissingError>()(
  "SlackCircleOwnerMissingError",
  { importId: Schema.String },
) {}

export interface CircleOwner {
  readonly id: string;
  readonly userId: string;
}

export const resolveCircleOwner = Effect.fn("slackImport.resolveCircleOwner")(function* (
  imported: SlackImportRow,
) {
  const db = yield* PrismaService;

  const preferred = Array.filterMap(
    [imported.circlesConfirmedByMemberId, imported.createdByMemberId],
    Option.fromNullable,
  );
  const candidates = yield* db.member.findMany({
    where: {
      organizationId: imported.organizationId,
      deactivated: false,
      OR: [{ id: { in: preferred } }, { role: "owner" }],
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, userId: true, role: true },
  });
  const ranked = Array.appendAll(
    Array.filterMap(preferred, (id) => Array.findFirst(candidates, (member) => member.id === id)),
    Array.filter(candidates, ({ role }) => role === "owner"),
  );

  return yield* Option.match(Array.head(ranked), {
    onNone: () => Effect.fail(new SlackCircleOwnerMissingError({ importId: imported.id })),
    onSome: ({ id, userId }) => Effect.succeed<CircleOwner>({ id, userId }),
  });
});
