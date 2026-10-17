import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type {
  AppReleaseTarget,
  AppVersionAuthor,
  AppVersionPublication,
  PublishableApp,
} from "./types";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  type AppCreatedVia,
  appAccessCategories,
  storedAppAccessGrants,
  widenedAppAccess,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { HOSTING_TO_WIRE } from "./dto";

const VERSION_CREATED_VIA = {
  member: "cli",
  agentBuilder: "agent_builder",
  githubOidc: "github_action",
} as const satisfies Record<AppVersionAuthor["kind"], AppCreatedVia>;

export const versionCreatedVia = (author: AppVersionAuthor) => VERSION_CREATED_VIA[author.kind];

interface CaptureVersionOutcomeOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly author: AppVersionAuthor;
  readonly target: AppReleaseTarget;
  readonly publication: AppVersionPublication;
}

const ownerUserId = Effect.fn("apps.ownerUserId")(function* (app: PublishableApp) {
  const db = yield* PrismaService;

  const owner = yield* Option.match(Option.fromNullable(app.ownerMemberId), {
    onNone: () => Effect.succeed(null),
    onSome: (id) => db.member.findUnique({ where: { id }, select: { userId: true } }),
  });

  return Option.map(Option.fromNullable(owner), ({ userId }) => userId);
});

const versionSubject = Effect.fn("apps.versionSubject")(function* (
  app: PublishableApp,
  author: AppVersionAuthor,
) {
  if (author.kind !== "githubOidc") {
    return Option.some({
      userId: author.userId,
      memberId: author.memberId,
      orgId: app.organizationId,
    });
  }

  const userId = yield* ownerUserId(app);

  return Option.map(userId, (id) => ({
    userId: id,
    memberId: app.ownerMemberId ?? undefined,
    orgId: app.organizationId,
  }));
});

export const captureVersionOutcome = Effect.fn("apps.captureVersionOutcome")(function* ({
  app,
  manifest,
  author,
  target,
  publication,
}: CaptureVersionOutcomeOptions) {
  const analytics = yield* AnalyticsService;

  if (target === "preview" && app.hosting === "Hosted") return;

  const subject = yield* versionSubject(app, author);

  if (Option.isNone(subject)) return;

  const session = analytics.forSubject(subject.value);
  const { version, rollout, accessWidened } = publication;

  if (target === "preview") {
    return yield* session.capture("app_preview_published", {
      app_id: app.id,
      version_id: version.id,
      version_number: version.number,
      hosting: HOSTING_TO_WIRE[app.hosting],
      created_via: versionCreatedVia(author),
    });
  }

  yield* session.capture("app_version_published", {
    app_id: app.id,
    version_id: version.id,
    version_number: version.number,
    created_via: versionCreatedVia(author),
    access_widened: accessWidened.length > 0,
    icon_set_in_code: manifest.icon !== undefined,
    installs_updated: rollout.updated,
    installs_awaiting_reconsent: rollout.awaitingReconsent,
    $insert_id: `app-version-published-${version.id}`,
  });
  yield* session
    .capture("app_reconsent_required", {
      app_id: app.id,
      version_id: version.id,
      version_number: version.number,
      installs_awaiting_reconsent: rollout.awaitingReconsent,
      widened: appAccessCategories(accessWidened),
      $insert_id: `app-reconsent-required-${version.id}`,
    })
    .pipe(Effect.when(() => rollout.awaitingReconsent > 0));
});

export const releasedPublication = Effect.fn("apps.releasedPublication")(function* (
  publication: AppVersionPublication,
) {
  const db = yield* PrismaService;

  if (publication.created) return publication;

  const { version } = publication;
  const current = yield* db.appVersion.findUniqueOrThrow({
    where: { id: version.id },
    select: { manifest: true },
  });
  const previous = yield* db.appVersion.findFirst({
    where: {
      appId: version.appId,
      number: { lt: version.number },
      status: { in: ["Published", "Superseded"] },
    },
    orderBy: { number: "desc" },
    select: { manifest: true },
  });
  const updated = yield* db.appInstall.count({ where: { versionId: version.id } });
  const awaitingReconsent = yield* db.appInstall.count({
    where: { appId: version.appId, kind: "Workspace", status: "AwaitingReconsent" },
  });

  return {
    ...publication,
    accessWidened: Option.match(Option.fromNullable(previous), {
      onNone: () => [],
      onSome: ({ manifest }) =>
        widenedAppAccess(storedAppAccessGrants(manifest), storedAppAccessGrants(current.manifest)),
    }),
    rollout: { updated, awaitingReconsent },
  };
});
