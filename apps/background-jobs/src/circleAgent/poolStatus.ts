import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export const poolUsable = Effect.fn("circleAgent.poolUsable")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const status = yield* db.workspaceModelPoolStatus.findUnique({
    where: { organizationId },
    select: { claudeUsable: true, codexUsable: true },
  });

  return Option.exists(
    Option.fromNullable(status),
    ({ claudeUsable, codexUsable }) => claudeUsable || codexUsable,
  );
});
