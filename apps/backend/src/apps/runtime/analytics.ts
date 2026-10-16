import type { CaptureAppHostedDeployedOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

export const captureAppHostedDeployed = Effect.fn("apps.runtime.captureHostedDeployed")(
  function* ({ versionId, target, source, actor, createdVia }: CaptureAppHostedDeployedOptions) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const version = yield* db.appVersion.findUnique({
      where: { id: versionId },
      select: {
        number: true,
        createdByMemberId: true,
        app: { select: { id: true, organizationId: true, ownerMemberId: true } },
      },
    });

    if (version === null) return;

    const authorMemberId = Option.fromNullable(
      actor?.memberId ?? version.createdByMemberId ?? version.app.ownerMemberId,
    );
    const author = yield* Option.match(authorMemberId, {
      onNone: () => Effect.succeed(null),
      onSome: (id) => db.member.findUnique({ where: { id }, select: { id: true, userId: true } }),
    });

    if (author === null) return;

    yield* analytics
      .forSubject({ userId: author.userId, memberId: author.id, orgId: version.app.organizationId })
      .capture("app_hosted_deployed", {
        app_id: version.app.id,
        version_id: versionId,
        version_number: version.number,
        target,
        source,
        created_via: createdVia,
        ...(source === "deploy"
          ? { $insert_id: `app-hosted-deployed-${versionId}-${target}` }
          : {}),
      });
  },
  logAndIgnoreFailure({ label: "Could not capture the hosted app deployment" }),
);
