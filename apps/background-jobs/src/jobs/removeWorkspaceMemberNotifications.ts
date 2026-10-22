import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { RemoveWorkspaceMemberNotificationsDefinition } from "#jobDefinitions/removeWorkspaceMemberNotifications";
import { implementJob } from "#lib/jobs/index";
import { deleteMemberNotifications } from "#lib/notifications/cleanup";

export const RemoveWorkspaceMemberNotifications = implementJob(
  RemoveWorkspaceMemberNotificationsDefinition,
  {
    run: Effect.fn("RemoveWorkspaceMemberNotificationsJob.run")(function* ({
      memberId,
      revokedAt,
    }) {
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
  },
);
