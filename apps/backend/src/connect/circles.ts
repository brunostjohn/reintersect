import type { TeamVisibility } from "@reintersect/database/generatedClient";
import type { Paid } from "#middleware/paid/definition";
import type { ExternalCircleOrigin } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { AlreadyExistsException, InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { createCircleSlugSuffixes } from "@reintersect/zero/helpers";
import { freeCircleSlug, teamClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, Match, Option, Predicate, pipe, Schema } from "effect";
import slugify from "slugify";
import { DbError } from "#errors/index";
import { scheduleCircleSync } from "#meilisearchSync";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import { teamServerMutators } from "#mutations/server/team";

const FALLBACK_CIRCLE_SLUG = "connected";

const CircleCreationFailure = Schema.Union(InvalidArgumentException, AlreadyExistsException);

const circleSlug = (name: string) =>
  pipe(
    slugify(name, { lower: true, strict: true, trim: true }).replace(/-+/g, "-"),
    Option.liftPredicate((slug) => slug.length > 0),
    Option.getOrElse(() => FALLBACK_CIRCLE_SLUG),
  );

interface CircleCreationContext {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

interface SystemCircle {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly visibility: TeamVisibility;
}

interface SyncSystemCircleOptions {
  readonly ctx: CircleCreationContext;
  readonly circle: SystemCircle;
}

const syncSystemCircle = Effect.fn("connect.syncSystemCircle")(function* ({
  ctx,
  circle,
}: SyncSystemCircleOptions) {
  const tx = yield* TransactionService;
  const analytics = yield* AnalyticsService;

  const members = yield* tx.run(
    builder.teamMember.where("teamId", "=", circle.id).where("disabled", "=", false),
  );

  yield* invalidateMeilisearchTokens(Array.map(members, ({ memberId }) => memberId)).pipe(
    Effect.when(() => circle.visibility === "public"),
  );
  yield* defer(
    scheduleCircleSync(circle.id),
    analytics.sessionFromCtx(ctx, { circleId: circle.id }).groupIdentify("team", circle.id, {
      name: circle.name,
      organization_id: ctx.orgId,
      slug: circle.slug,
      visibility: circle.visibility,
    }),
  );
});

interface CreateExternalCircleOptions {
  readonly paid: Paid;
  readonly teamId: string;
  readonly name: string;
  readonly emoji: string;
  readonly visibility: TeamVisibility;
  readonly origin: ExternalCircleOrigin;
  readonly createdAt: number;
}

export const createExternalCircle = Effect.fn("connect.createExternalCircle")(
  function* ({
    paid,
    teamId,
    name,
    emoji,
    visibility,
    origin,
    createdAt,
  }: CreateExternalCircleOptions) {
    const ctx = { memberId: paid.member.id, orgId: paid.org.id, userId: paid.user.id };

    const slug = yield* freeCircleSlug({
      slug: circleSlug(name),
      suffixes: createCircleSlugSuffixes(),
      orgId: ctx.orgId,
    });
    const args = {
      id: teamId,
      teamMemberId: createId(),
      slug,
      name,
      emoji,
      visibility,
      external: true,
      createdAt,
    };

    yield* Effect.if(origin === "member", {
      onTrue: () => teamServerMutators.create.effect({ args, ctx }),
      onFalse: () =>
        teamClientMutators.create
          .effect({ args, ctx })
          .pipe(Effect.zipRight(syncSystemCircle({ ctx, circle: args }))),
    });

    return slug;
  },
  Effect.catchAll((error) =>
    Match.value(error).pipe(
      Match.when(Schema.is(CircleCreationFailure), (failure) => Effect.fail(failure)),
      Match.when(Predicate.isTagged("ZeroError"), () =>
        Effect.fail(new DbError({ message: "Failed to create the connected circle" })),
      ),
      Match.orElse((unexpected) => Effect.die(unexpected)),
    ),
  ),
);
