import type { PublicLinkPathOptions } from "@reintersect/effect/schema/permalinkUrls";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import {
  CALL_WITH_PUBLIC_PAGE,
  invalidatePublicRecaps,
  PUBLICLY_READABLE_CALL,
} from "#calls/publicRecapInvalidation";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const PUBLIC_LINK_REVALIDATION_BATCH = 20;

const PUBLIC_LINK_REVALIDATION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000 },
} as const;

export const PUBLIC_LINK_REF_SELECT = { kind: true, token: true } as const;

export interface InvalidatePublicLinksOptions {
  readonly links: ReadonlyArray<PublicLinkPathOptions>;
}

export const invalidatePublicLinks = Effect.fn("publicLinks.invalidate")(function* ({
  links,
}: InvalidatePublicLinksOptions) {
  const backgroundJobs = yield* BackgroundJobs;

  yield* Effect.forEach(
    Array.chunksOf(links, PUBLIC_LINK_REVALIDATION_BATCH),
    (batch) =>
      backgroundJobs("revalidate-public-links", {
        payload: { links: batch },
        ...PUBLIC_LINK_REVALIDATION_JOB_OPTIONS,
      }).pipe(
        logAndIgnoreFailure({
          label: "Scheduling public link revalidation failed",
          context: { linkCount: batch.length },
        }),
      ),
    { discard: true },
  );
});

export interface InvalidateTeamPublicLinksOptions {
  readonly teamId: string;
  readonly createdById?: string;
}

export const invalidateTeamPublicLinks = Effect.fn("publicLinks.invalidateTeam")(
  function* ({ teamId, createdById }: InvalidateTeamPublicLinksOptions) {
    const db = yield* PrismaService;

    const team = yield* db.team.findUnique({ where: { id: teamId }, select: { orgId: true } });
    const unboundStories = Option.match(Option.fromNullable(team), {
      onNone: () => [],
      onSome: ({ orgId }) => [{ kind: "story" as const, teamId: null, organizationId: orgId }],
    });
    const links = yield* db.publicLink.findMany({
      where: { OR: [{ teamId }, ...unboundStories], createdById },
      select: PUBLIC_LINK_REF_SELECT,
    });

    yield* invalidatePublicLinks({ links });
  },
  logAndIgnoreFailure({ label: "Invalidating a circle's public links failed" }),
);

export interface InvalidateStoryPublicLinksOptions {
  readonly storyIds: ReadonlyArray<string>;
}

export const invalidateStoryPublicLinks = Effect.fn("publicLinks.invalidateStories")(
  function* ({ storyIds }: InvalidateStoryPublicLinksOptions) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(storyIds)) return;

    const links = yield* db.publicLink.findMany({
      where: { storyId: { in: Array.dedupe(storyIds) }, kind: "story" },
      select: PUBLIC_LINK_REF_SELECT,
    });

    yield* invalidatePublicLinks({ links });
  },
  logAndIgnoreFailure({ label: "Invalidating a story's public links failed" }),
);

export const invalidateWorkspacePublicPages = Effect.fn("calls.publicPages.invalidateWorkspace")(
  function* (organizationId: string) {
    const db = yield* PrismaService;

    const calls = yield* db.call.findMany({
      where: { organizationId, ...CALL_WITH_PUBLIC_PAGE },
      select: { id: true },
    });
    const links = yield* db.publicLink.findMany({
      where: { organizationId },
      select: PUBLIC_LINK_REF_SELECT,
    });

    yield* invalidatePublicRecaps({ callIds: Array.map(calls, ({ id }) => id) });
    yield* invalidatePublicLinks({ links });
  },
  logAndIgnoreFailure({ label: "Invalidating a workspace's public pages failed" }),
);

export const invalidateUserPublicPages = Effect.fn("calls.publicPages.invalidateUser")(
  function* (userId: string) {
    const db = yield* PrismaService;

    const participations = yield* db.callParticipant.findMany({
      where: { member: { userId }, call: { status: "ended", ...PUBLICLY_READABLE_CALL } },
      select: { callId: true },
      distinct: ["callId"],
    });
    const invitations = yield* db.callInvite.findMany({
      where: { invitedBy: { userId }, tokenHash: { not: null } },
      select: { callId: true },
      distinct: ["callId"],
    });
    const links = yield* db.publicLink.findMany({
      where: { createdBy: { userId } },
      select: PUBLIC_LINK_REF_SELECT,
    });

    yield* invalidatePublicRecaps({
      callIds: Array.dedupe(Array.map([...participations, ...invitations], ({ callId }) => callId)),
    });
    yield* invalidatePublicLinks({ links });
  },
  logAndIgnoreFailure({ label: "Invalidating a user's public pages failed" }),
);
