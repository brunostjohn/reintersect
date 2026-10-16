import type { AppInvocationSurface } from "@reintersect/effect/services";
import type { InvocationActor, InvocationInstall } from "./types";
import { PrismaService } from "@reintersect/database";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { AppInvocationRejectedError, appInstallReachesCircle } from "@reintersect/effect/services";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect, Match } from "effect";
import { appChatSurfaceActive } from "#public/apps/chatSurface";

interface RequireSurfaceOptions {
  readonly actor: InvocationActor;
  readonly install: InvocationInstall;
  readonly surface: AppInvocationSurface;
}

const unavailable = () => new AppInvocationRejectedError({ reason: "unavailable" });

type CircleSurface = Extract<AppInvocationSurface, { readonly kind: "circle" }>;

type DmSurface = Extract<AppInvocationSurface, { readonly kind: "dm" }>;

const requireCircleSurface = Effect.fn("appInvocations.requireCircleSurface")(function* (
  { actor, install }: Omit<RequireSurfaceOptions, "surface">,
  { circleId, conversationId }: CircleSurface,
) {
  const db = yield* PrismaService;

  const circle = yield* db.team.findFirst({
    where: {
      id: circleId,
      orgId: actor.orgId,
      teamMembers: {
        some: { memberId: actor.memberId, disabled: false, member: { deactivated: false } },
      },
    },
    select: {
      id: true,
      orgId: true,
      kind: true,
      visibility: true,
      external: true,
      connectPeer: { select: CHAT_CAPABLE_PEER_SELECT },
    },
  });

  if (circle === null || circle.external) return yield* unavailable();

  const reaches =
    install.kind === "Workspace" ||
    (yield* appInstallReachesCircle({ installId: install.installId, circle }));

  if (!reaches) return yield* unavailable();

  yield* assertCircleWritableViaPrisma(circleId).pipe(
    Effect.catchTags({ ConnectCircleReadOnlyError: () => unavailable() }),
  );

  if (conversationId === null) {
    if (!(yield* appChatSurfaceActive({ install, circle }))) return yield* unavailable();

    return { teamId: circleId, postId: null, partnerMemberId: null };
  }

  const post = yield* db.teamMessageBoardPost.findFirst({
    where: { id: conversationId, teamId: circleId, mergedIntoPostId: null },
    select: { id: true },
  });

  if (post === null) return yield* new AppInvocationRejectedError({ reason: "missing" });

  return { teamId: circleId, postId: post.id, partnerMemberId: null };
});

const requireDmSurface = Effect.fn("appInvocations.requireDmSurface")(function* (
  { actor }: Omit<RequireSurfaceOptions, "surface">,
  { partnerMemberId }: DmSurface,
) {
  const db = yield* PrismaService;

  const partner = yield* db.member.findFirst({
    where: { id: partnerMemberId, organizationId: actor.orgId, deactivated: false },
    select: { id: true },
  });

  if (partner === null || partner.id === actor.memberId) return yield* unavailable();

  return { teamId: null, postId: null, partnerMemberId: partner.id };
});

export const requireInvocationSurface = ({ surface, ...options }: RequireSurfaceOptions) =>
  Match.value(surface).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: (circle) => requireCircleSurface(options, circle),
      dm: (dm) => requireDmSurface(options, dm),
    }),
  );
