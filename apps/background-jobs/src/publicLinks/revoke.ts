import type { WorkspaceRevokeScope } from "#publicLinks/revokeScope";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { invalidatePublicRecaps } from "#calls/publicRecapInvalidation";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { invalidatePublicLinks, PUBLIC_LINK_REF_SELECT } from "#publicLinks/invalidation";
import { revokedLinksWhere, revokedRecapsWhere } from "#publicLinks/revokeScope";

const REVOKE_WORKSPACE_PUBLIC_LINKS_JOB_OPTIONS = {
  attempts: 6,
  backoff: { type: "exponential", delay: 10_000, jitter: 0.2 },
} as const;

export const revokeWorkspacePublicLinks = Effect.fn("publicLinks.revokeWorkspace")(function* (
  scope: WorkspaceRevokeScope,
) {
  const db = yield* PrismaService;
  const backgroundJobs = yield* BackgroundJobs;

  yield* Effect.annotateCurrentSpan({ "organization.id": scope.organizationId });

  const [links, calls, organization] = yield* Effect.all(
    [
      db.publicLink.findMany({ where: revokedLinksWhere(scope), select: PUBLIC_LINK_REF_SELECT }),
      db.call.findMany({ where: revokedRecapsWhere(scope), select: { id: true } }),
      db.organization.findUnique({
        where: { id: scope.organizationId },
        select: { publicLinksEnabled: true },
      }),
    ],
    { concurrency: 3 },
  );
  const pagesRefuse = Option.exists(
    Option.fromNullable(organization),
    ({ publicLinksEnabled }) => !publicLinksEnabled,
  );

  yield* Effect.all(
    [
      invalidatePublicLinks({ links }),
      invalidatePublicRecaps({ callIds: Array.map(calls, ({ id }) => id) }),
    ],
    { discard: true },
  ).pipe(Effect.when(() => pagesRefuse));
  yield* backgroundJobs("revoke-workspace-public-links", {
    payload: scope,
    ...REVOKE_WORKSPACE_PUBLIC_LINKS_JOB_OPTIONS,
  });

  return { linkCount: links.length, recapCount: calls.length };
});
