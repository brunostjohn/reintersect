import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { invalidatePublicLinks } from "#publicLinks/invalidation";

export type StoryLinkStopReason = "audience_moved" | "refresh_failed";

const STOPPED_LINK_SELECT = {
  id: true,
  kind: true,
  token: true,
  shape: true,
  teamId: true,
  storyId: true,
} satisfies Prisma.PublicLinkSelect;

type StoppedLink = Prisma.PublicLinkGetPayload<{ select: typeof STOPPED_LINK_SELECT }>;

interface CaptureStoppedOptions {
  readonly organizationId: string;
  readonly reason: StoryLinkStopReason;
  readonly link: StoppedLink;
}

const captureStopped = Effect.fn("publicLinks.story.captureStopped")(function* ({
  organizationId,
  reason,
  link,
}: CaptureStoppedOptions) {
  const analytics = yield* AnalyticsService;

  yield* analytics
    .forAgent({ orgId: organizationId, circleId: link.teamId ?? undefined })
    .capture("public_link_stopped", {
      link_kind: link.kind,
      link_shape: link.shape,
      target_link_id: link.id,
      target_source_id: link.storyId ?? "",
      stopped_by: reason,
      $insert_id: `public_link_stopped:${link.id}`,
    });
});

export interface StopStoryPublicLinksOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly reason: StoryLinkStopReason;
}

export const stopStoryPublicLinks = Effect.fn("publicLinks.story.stop")(function* ({
  organizationId,
  storyId,
  reason,
}: StopStoryPublicLinksOptions) {
  const db = yield* PrismaService;

  const links = yield* db.publicLink.findMany({
    where: { organizationId, storyId, kind: "story" },
    select: STOPPED_LINK_SELECT,
  });

  if (!Array.isNonEmptyReadonlyArray(links)) return 0;

  yield* db.publicLink.deleteMany({ where: { id: { in: Array.map(links, ({ id }) => id) } } });
  yield* invalidatePublicLinks({ links: Array.map(links, ({ kind, token }) => ({ kind, token })) });
  yield* Effect.forEach(links, (link) => captureStopped({ organizationId, reason, link }), {
    discard: true,
  });
  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "publicLinks.stopped": links.length,
    "publicLinks.stop_reason": reason,
  });

  return links.length;
});
