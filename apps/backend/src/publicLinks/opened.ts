import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { resolveLiveLink } from "./liveness";

export const recordPublicLinkOpen = Effect.fn("publicLinks.open")(function* (token: string) {
  const analytics = yield* AnalyticsService;

  const link = yield* resolveLiveLink(token);

  yield* analytics
    .forSubject({
      memberId: link.createdById,
      userId: link.createdBy.userId,
      orgId: link.organizationId,
      circleId: link.post?.teamId,
    })
    .capture("public_link_opened", { link_kind: link.kind, target_link_id: link.id });
});
