import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { dbFailure } from "#apps/registry/access";

interface CircleTakesAppReferencesOptions {
  readonly organizationId: string;
  readonly circleId: string | undefined;
}

export const circleTakesAppReferences = Effect.fn("appReferences.circleTakesAppReferences")(
  function* ({ organizationId, circleId }: CircleTakesAppReferencesOptions) {
    const db = yield* PrismaService;

    if (circleId === undefined) return true;

    const circle = yield* db.team
      .findFirst({ where: { id: circleId, orgId: organizationId }, select: { external: true } })
      .pipe(Effect.mapError(dbFailure("Failed to read the circle")));

    return Option.exists(Option.fromNullable(circle), ({ external }) => !external);
  },
);
