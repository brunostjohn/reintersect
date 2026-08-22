import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { deleteMemberNotifications } from "#lib/notifications/cleanup";

export const RemoveWorkspaceMemberNotifications = createJob({
  id: "remove-workspace-member-notifications",
  payload: Schema.Struct({
    memberId: Schema.String,
    revokedAt: Schema.Int,
  }),
  run: Effect.fn("RemoveWorkspaceMemberNotificationsJob.run")(function* ({ memberId, revokedAt }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ memberId, revokedAt });

    const deactivatedMember = yield* db.member.findUnique({
      where: { id: memberId, deactivated: true },
      select: { id: true },
    });

    yield* deleteMemberNotifications(memberId, new Date(revokedAt)).pipe(
      Effect.when(() => Boolean(deactivatedMember)),
    );
  }),
});
