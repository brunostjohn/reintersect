import { PrismaService } from "@reintersect/database";
import { Slack, uploadOrgImageBytes } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { SLACK_IMAGE_MAX_BYTES } from "#slackImport/constants";

interface ApplySlackWorkspaceLogoOptions {
  readonly importId: string;
}

export const applySlackWorkspaceLogo = Effect.fn(
  function* ({ importId }: ApplySlackWorkspaceLogoOptions) {
    const db = yield* PrismaService;
    const slack = yield* Slack;
    const transforms = yield* ImageTransformScheduler;

    const imported = yield* db.slackImport.findUniqueOrThrow({
      where: { id: importId },
      select: {
        organizationId: true,
        logoAppliedAt: true,
        slackTeamIconUrl: true,
        organization: { select: { logo: true } },
      },
    });
    const iconUrl = Option.fromNullable(imported.slackTeamIconUrl);

    if (imported.organization.logo !== null) return;
    if (imported.logoAppliedAt !== null) return;
    if (Option.isNone(iconUrl)) return;

    const icon = yield* slack.downloadImage({
      url: iconUrl.value,
      maxBytes: SLACK_IMAGE_MAX_BYTES,
    });
    const key = yield* uploadOrgImageBytes({ ...icon, orgId: imported.organizationId });
    const appliedAt = new Date(yield* Clock.currentTimeMillis);

    const { count } = yield* db.organization.updateMany({
      where: { id: imported.organizationId, logo: null },
      data: { logo: key, imageTransformedAt: null },
    });

    if (count === 0) return;

    yield* db.slackImport.update({ where: { id: importId }, data: { logoAppliedAt: appliedAt } });
    yield* transforms.scheduleTransform({ _tag: "org", id: imported.organizationId }, key);
  },
  (effect, { importId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Skipped the Slack workspace logo", { cause, importId }),
      ),
      Effect.withSpan("slackImport.applySlackWorkspaceLogo", { attributes: { importId } }),
    ),
);
