import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { revokedLinksWhere, revokedRecapsWhere } from "#publicLinks/revokeScope";

export const RevokeWorkspacePublicLinks = createJob({
  id: "revoke-workspace-public-links",
  payload: Schema.Struct({ organizationId: Schema.String, sharedBefore: Schema.Date }),
  run: Effect.fn("RevokeWorkspacePublicLinksJob.run")(function* (scope) {
    const db = yield* PrismaService;

    const deleted = yield* db.publicLink.deleteMany({ where: revokedLinksWhere(scope) });
    const cleared = yield* db.call.updateMany({
      where: revokedRecapsWhere(scope),
      data: { recapShareToken: null, recapSharedAt: null, recapSharedById: null },
    });

    yield* Effect.logInfo("Revoked a workspace's public links", {
      organizationId: scope.organizationId,
      linkCount: deleted.count,
      recapCount: cleared.count,
    });
  }),
});
