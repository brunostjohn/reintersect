import { PrismaService } from "@reintersect/database";
import { isPublicEmailDomain, normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Array, Effect, Option, pipe, String } from "effect";
import { DbError } from "#errors/index";

export interface FindProspectCircleOptions {
  readonly homeOrganizationId: string;
  readonly email: string;
}

export const findProspectCircle = Effect.fn("connect.findProspectCircle")(function* ({
  homeOrganizationId,
  email,
}: FindProspectCircleOptions) {
  const db = yield* PrismaService;

  const address = pipe(email, String.trim, String.toLowerCase);
  const domain = Option.filter(
    normalizeEmailDomain(address),
    (found) => !isPublicEmailDomain(found),
  );
  const links = yield* db.prospectCircle
    .findMany({
      where: {
        OR: [
          { email: address },
          ...Option.toArray(Option.map(domain, (found) => ({ domain: found }))),
        ],
        team: { orgId: homeOrganizationId, external: true, connectPeer: { is: null } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { email: true, backfill: true, team: { select: { id: true, slug: true } } },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the prospect circles" })));

  const byEmail = Array.findFirst(links, (link) => link.email === address);
  const match = Option.orElse(byEmail, () => Array.head(links));

  yield* Effect.annotateCurrentSpan({
    prospect_match: Option.match(match, {
      onNone: () => "none",
      onSome: () => (Option.isSome(byEmail) ? "email" : "domain"),
    }),
  });

  return Option.map(match, ({ backfill, team }) => ({ ...team, backfill }));
});
