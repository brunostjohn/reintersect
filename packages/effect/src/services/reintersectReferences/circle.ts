import type { Prisma } from "@reintersect/database";
import type { ReintersectCircleReferenceDetails } from "#schema/externalReferences/reintersectDetails";
import type { ReintersectCircleTarget, ResolveReintersectKindOptions } from "./types";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { Effect, Option } from "effect";
import { REINTERSECT_REFERENCE_LABELS } from "#schema/connectorResources";
import { bounded, nonEmpty, presentOr, restrictedDetails } from "./shared";

const EMOJI_LIMIT = 64;

const CIRCLE_REFERENCE_SELECT = {
  id: true,
  name: true,
  slug: true,
  emoji: true,
  description: true,
  visibility: true,
  external: true,
} satisfies Prisma.TeamSelect;

export const resolveCircleReference = Effect.fn("ReintersectReferences.resolveCircle")(function* ({
  orgId,
  session,
  target,
}: ResolveReintersectKindOptions<ReintersectCircleTarget>) {
  const db = yield* PrismaService;

  const circle = yield* presentOr(
    db.team.findFirst({
      where: { slug: target.identifier, orgId },
      select: CIRCLE_REFERENCE_SELECT,
    }),
    "This circle is gone",
  );
  const open = yield* Option.match(Option.fromNullable(session), {
    onNone: () => Effect.succeed(true),
    onSome: (viewer) =>
      db.team
        .findFirst({
          where: { AND: [{ id: circle.id }, teamAccessibleBy(viewer)] },
          select: { id: true },
        })
        .pipe(Effect.map((team) => team !== null)),
  });

  if (!open) return restrictedDetails(target);

  return {
    provider: "reintersect",
    kind: "circle",
    access: "full",
    identifier: target.identifier,
    url: target.url,
    title: Option.getOrElse(
      Option.map(nonEmpty(circle.name), bounded),
      () => REINTERSECT_REFERENCE_LABELS.circle,
    ),
    description: Option.getOrNull(Option.map(nonEmpty(circle.description), bounded)),
    circleId: circle.id,
    circleSlug: bounded(circle.slug),
    circleEmoji: Option.getOrNull(
      Option.map(nonEmpty(circle.emoji), (emoji) => bounded(emoji, EMOJI_LIMIT)),
    ),
    visibility: circle.visibility,
    external: circle.external,
  } satisfies typeof ReintersectCircleReferenceDetails.Type;
});
