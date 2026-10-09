import type { Prisma } from "@reintersect/database/generatedClient";
import { HttpApiError } from "@effect/platform";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { isPublicLinkTokenShape } from "@reintersect/effect/schema";
import { Effect, Match, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { readCachedVerdict } from "#passport/cache";
import { passportEnabled } from "#passport/flag";

const LIVE_LINK_SELECT = {
  id: true,
  kind: true,
  token: true,
  organizationId: true,
  createdById: true,
  passportMemberId: true,
  includeReplies: true,
  title: true,
  snapshotAt: true,
  organization: { select: { name: true, logo: true, publicLinksEnabled: true } },
  createdBy: {
    select: {
      userId: true,
      deactivated: true,
      user: {
        select: { firstName: true, lastName: true, name: true, image: true, email: true },
      },
    },
  },
  post: {
    select: {
      id: true,
      teamId: true,
      currentDecisionId: true,
      team: {
        select: { name: true, emoji: true, external: true, connectPeer: { select: { id: true } } },
      },
    },
  },
  agentConversation: { select: { id: true, memberId: true, deletedAt: true } },
} satisfies Prisma.PublicLinkSelect;

export type LiveLink = Prisma.PublicLinkGetPayload<{ select: typeof LIVE_LINK_SELECT }>;

const linkFailure = () => new DbError({ message: "Failed to load the public link" });

const ownerCanReadChat = (link: LiveLink) =>
  link.agentConversation?.memberId === link.createdById &&
  link.agentConversation.deletedAt === null;

const bearerStillHasPassport = Effect.fn("publicLinks.bearerStillHasPassport")(function* (
  link: LiveLink,
) {
  if (link.passportMemberId !== link.createdById) return false;

  const enabled = yield* passportEnabled({
    org: { id: link.organizationId },
    user: { id: link.createdBy.userId, email: link.createdBy.user.email },
  });

  if (!enabled) return false;

  const verdict = yield* readCachedVerdict({
    memberId: link.createdById,
    orgId: link.organizationId,
    userId: link.createdBy.userId,
  });

  yield* Effect.annotateCurrentSpan("publicLink.passport.verdict_cached", Option.isSome(verdict));

  return Option.getOrElse(verdict, () => true);
});

const sharerCanReadPost = Effect.fn("publicLinks.sharerCanReadPost")(function* (link: LiveLink) {
  const db = yield* PrismaService;

  const { post } = link;

  if (post === null || post.team.external || post.team.connectPeer !== null) return false;
  if (link.kind === "decision" && post.currentDecisionId === null) return false;

  const readable = yield* db.team
    .count({
      where: {
        AND: [
          { id: post.teamId },
          teamAccessibleBy({
            memberId: link.createdById,
            orgId: link.organizationId,
            userId: link.createdBy.userId,
          }),
        ],
      },
    })
    .pipe(Effect.mapError(linkFailure));

  return readable > 0;
});

const sharerCanRead = (link: LiveLink) =>
  Match.value(link.kind).pipe(
    Match.when("agentChat", () => Effect.succeed(ownerCanReadChat(link))),
    Match.when("passport", () => bearerStillHasPassport(link)),
    Match.whenOr("post", "decision", () => sharerCanReadPost(link)),
    Match.exhaustive,
  );

export const resolveLiveLink = Effect.fn("publicLinks.resolveLiveLink")(function* (token: string) {
  const db = yield* PrismaService;

  if (!isPublicLinkTokenShape(token)) return yield* new PublicLinkUnavailableError();

  const link = yield* db.publicLink.findUnique({ where: { token }, select: LIVE_LINK_SELECT }).pipe(
    Effect.mapError(linkFailure),
    Effect.flatMap(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () => Effect.fail(new PublicLinkUnavailableError())),
  );

  yield* Effect.annotateCurrentSpan({ "publicLink.id": link.id, "publicLink.kind": link.kind });

  if (!link.organization.publicLinksEnabled || link.createdBy.deactivated) {
    return yield* new PublicLinkUnavailableError();
  }

  const readable = yield* sharerCanRead(link);

  if (!readable) return yield* new PublicLinkUnavailableError();

  return link;
});

export interface RequireCurrentSnapshotOptions<S extends { readonly token: string }> {
  readonly token: string;
  readonly snapshot: S | null;
}

export const requireCurrentSnapshot = <S extends { readonly token: string }>({
  token,
  snapshot,
}: RequireCurrentSnapshotOptions<S>) =>
  pipe(
    Option.fromNullable(snapshot),
    Option.filter((row) => row.token === token),
    Effect.orElseFail(() => new HttpApiError.ServiceUnavailable()),
  );
