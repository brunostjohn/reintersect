import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { RevokeWorkspacePublicLinksDefinition } from "#jobDefinitions/revokeWorkspacePublicLinks";
import { implementJob } from "#lib/jobs/index";
import { revokedLinksWhere, revokedRecapsWhere } from "#publicLinks/revokeScope";

export const RevokeWorkspacePublicLinks = implementJob(RevokeWorkspacePublicLinksDefinition, {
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
