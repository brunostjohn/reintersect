import type { Paid } from "#middleware/paid/definition";
import type { HomeCircle } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Clock, Effect } from "effect";
import { DbError } from "#errors/index";
import { teamServerMutators } from "#mutations/server/team";
import { runDeferredAfterCommit, runZeroInPrismaTransaction } from "#zero/effect/prismaTransaction";
import { createExternalCircle } from "./circles";

const HOME_CIRCLE_EMOJI = "🤝";

interface JoinEveryoneOptions {
  readonly teamId: string;
  readonly joinedAt: number;
}

const joinEveryone = Effect.fn("connect.joinHomeCircleForEveryone")(
  function* ({ teamId, joinedAt }: JoinEveryoneOptions) {
    const tx = yield* TransactionService;

    const unjoined = yield* tx.run(
      builder.teamMember
        .where("teamId", "=", teamId)
        .where("disabled", "=", false)
        .where("joinedAt", "IS", null),
    );

    yield* tx.mutate.teamMember
      .updateMany(Array.map(unjoined, ({ id }) => ({ id, joinedAt, updatedAt: joinedAt })))
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(unjoined)));
  },
  Effect.catchTag("ZeroError", () =>
    Effect.fail(new DbError({ message: "Failed to join everyone to the home circle" })),
  ),
);

interface CreateHomeCircleOptions {
  readonly paid: Paid;
  readonly name: string;
}

export const createHomeCircle = Effect.fn("connect.createHomeCircle")(function* ({
  paid,
  name,
}: CreateHomeCircleOptions) {
  const db = yield* PrismaService;

  const id = createId();
  const createdAt = yield* Clock.currentTimeMillis;

  const { value: slug, deferred } = yield* db.$transaction(
    runZeroInPrismaTransaction(
      createExternalCircle({
        paid,
        teamId: id,
        name,
        emoji: HOME_CIRCLE_EMOJI,
        visibility: "public",
        origin: "system",
        createdAt,
      }).pipe(Effect.tap(() => joinEveryone({ teamId: id, joinedAt: createdAt }))),
    ),
  );

  yield* runDeferredAfterCommit(deferred);

  return { id, slug, backfill: "none" } satisfies HomeCircle;
});

interface RemoveHomeCircleOptions {
  readonly paid: Paid;
  readonly circle: HomeCircle;
}

export const removeHomeCircle = Effect.fn("connect.removeHomeCircle")(
  function* ({ paid, circle }: RemoveHomeCircleOptions) {
    const db = yield* PrismaService;

    const ctx = { memberId: paid.member.id, orgId: paid.org.id, userId: paid.user.id };

    const { deferred } = yield* db.$transaction(
      runZeroInPrismaTransaction(
        teamServerMutators.delete.effect({ args: { slug: circle.slug }, ctx }),
      ),
    );

    yield* runDeferredAfterCommit(deferred);
  },
  (effect, { circle }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to remove the home circle of a failed home connection",
        context: { teamId: circle.id },
      }),
    ),
);
