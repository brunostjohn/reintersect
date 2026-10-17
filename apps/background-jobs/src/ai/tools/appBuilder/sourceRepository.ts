import type { ConversationType } from "@reintersect/database";
import type {
  HostedRepositoryRefusal,
  LinkAppRepositoryOutput,
  ShowAppPreviewOutput,
  TryAppPreviewOutput,
} from "@reintersect/database/agentTranscript";
import type { AppSourceLinkedVia, HostedRepositoryRecord } from "@reintersect/effect/services";
import type { AppBuilderUser, LinkAppRepositoryRequest, LinkableApp } from "./types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, HostedRepositories, isAdminRole } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Either, Option } from "effect";
import { loadUsableRepository } from "#ai/tools/hostedRepositories/access";
import { hostedRefusal } from "#ai/tools/hostedRepositories/refusals";
import {
  appSourceRepositorySummary,
  hostedRepositoryProviderName,
  hostedRepositorySummary,
} from "#ai/tools/hostedRepositories/summary";
import { AppBuilderTurn } from "./context";

const LIVE_STATUSES: ReadonlySet<HostedRepositoryRecord["status"]> = new Set(["Active", "Moving"]);

interface LoadLinkableAppOptions {
  readonly user: AppBuilderUser;
  readonly appId: string;
}

export const loadLinkableApp = Effect.fn("ai.appBuilder.loadLinkableApp")(function* ({
  user,
  appId,
}: LoadLinkableAppOptions) {
  const db = yield* PrismaService;

  const [app, member] = yield* Effect.all(
    [
      db.app.findFirst({
        where: { id: appId, organizationId: user.orgId, archivedAt: null },
        select: { id: true, name: true, slug: true, ownerMemberId: true, sourceRepositoryId: true },
      }),
      db.member.findFirst({
        where: { id: user.memberId, organizationId: user.orgId, deactivated: false },
        select: { role: true },
      }),
    ],
    { concurrency: 2 },
  );
  const found = Option.fromNullable(app);
  const manages = Option.exists(
    found,
    ({ ownerMemberId }) =>
      ownerMemberId === user.memberId ||
      Option.exists(Option.fromNullable(member), ({ role }) => isAdminRole(role)),
  );

  if (Option.isNone(found)) {
    return Either.left<HostedRepositoryRefusal>(
      hostedRefusal({
        reason: "app-not-found",
        message: "This app doesn't exist in the workspace",
      }),
    );
  }
  if (!manages) {
    return Either.left<HostedRepositoryRefusal>(
      hostedRefusal({
        reason: "app-forbidden",
        message: "Only the app's owner and workspace admins can keep its source",
      }),
    );
  }

  return Either.right<LinkableApp>({
    id: found.value.id,
    name: found.value.name,
    slug: found.value.slug,
    sourceRepositoryId: Option.fromNullable(found.value.sourceRepositoryId),
  });
});

export const alreadyLinkedRefusal = (repositoryId: string) =>
  hostedRefusal({
    reason: "app-already-linked",
    message: "This app already keeps its source in a repository",
    repositoryId,
  });

interface LinkAppSourceRepositoryOptions {
  readonly user: AppBuilderUser;
  readonly agentKind: ConversationType;
  readonly app: LinkableApp;
  readonly repository: HostedRepositoryRecord;
  readonly via: AppSourceLinkedVia;
}

const captureLinked = Effect.fn("ai.appBuilder.captureSourceLinked")(
  function* ({ user, agentKind, app, repository, via }: LinkAppSourceRepositoryOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics.forSubject(user).capture("app_source_linked", {
      app_id: app.id,
      repository_id: repository.id,
      provider: hostedRepositoryProviderName(repository),
      agent_kind: agentKind,
      via,
    });
  },
  logAndIgnoreFailure({ label: "Could not capture the app source link" }),
);

export const linkAppSourceRepository = Effect.fn("ai.appBuilder.linkSourceRepository")(function* (
  options: LinkAppSourceRepositoryOptions,
) {
  const db = yield* PrismaService;

  const { app, repository } = options;
  const linked = (status: "linked" | "already-linked"): LinkAppRepositoryOutput => ({
    status,
    appId: app.id,
    appName: app.name,
    repository: hostedRepositorySummary(repository),
  });

  if (Option.contains(app.sourceRepositoryId, repository.id)) return linked("already-linked");
  if (Option.isSome(app.sourceRepositoryId)) {
    return alreadyLinkedRefusal(app.sourceRepositoryId.value);
  }
  if (repository.kind !== "AppSource") {
    return hostedRefusal({ reason: "wrong-kind", message: "This repository isn't an app source" });
  }
  if (Option.isSome(repository.linkedApp)) {
    return hostedRefusal({
      reason: "repository-linked",
      message: "This repository already keeps another app's source",
    });
  }

  const { count } = yield* db.app
    .updateMany({
      where: { id: app.id, sourceRepositoryId: null, archivedAt: null },
      data: { sourceRepositoryId: repository.id },
    })
    .pipe(Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed({ count: 0 })));

  if (count === 0) {
    return hostedRefusal({
      reason: "repository-linked",
      message: "The app or the repository was linked by someone else just now",
    });
  }

  yield* captureLinked(options);

  return linked("linked");
});

export const linkAppRepository = Effect.fn("ai.appBuilder.linkAppRepository")(function* ({
  appId,
  repositoryId,
}: LinkAppRepositoryRequest) {
  const { user, agentKind } = yield* AppBuilderTurn;

  const app = yield* loadLinkableApp({ user, appId });

  if (Either.isLeft(app)) return app.left;

  const repository = yield* loadUsableRepository({ repositoryId, write: false });

  if (Either.isLeft(repository)) return repository.left;

  return yield* linkAppSourceRepository({
    user,
    agentKind,
    app: app.right,
    repository: repository.right,
    via: "link",
  });
});

export const appSourceRepositoryOf = Effect.fn("ai.appBuilder.appSourceRepository")(function* (
  appId: string,
) {
  const db = yield* PrismaService;
  const repositories = yield* HostedRepositories;

  const app = yield* db.app.findUnique({
    where: { id: appId },
    select: { sourceRepositoryId: true },
  });
  const repository = yield* Effect.transposeMapOption(
    Option.flatMapNullable(
      Option.fromNullable(app),
      ({ sourceRepositoryId }) => sourceRepositoryId,
    ),
    repositories.find,
  ).pipe(Effect.map(Option.flatten));

  return repository.pipe(
    Option.filter(({ status }) => LIVE_STATUSES.has(status)),
    Option.map(appSourceRepositorySummary),
    Option.getOrNull,
  );
});

export const withShownSourceRepository = Effect.fn("ai.appBuilder.withShownSourceRepository")(
  function* (output: ShowAppPreviewOutput) {
    if (output.status !== "ready") return output;

    const sourceRepository = yield* appSourceRepositoryOf(output.appId);

    return { ...output, sourceRepository } satisfies ShowAppPreviewOutput;
  },
);

export const withTriedSourceRepository = Effect.fn("ai.appBuilder.withTriedSourceRepository")(
  function* (output: TryAppPreviewOutput) {
    if (output.status === "failed") return output;

    const sourceRepository = yield* appSourceRepositoryOf(output.appId);

    return { ...output, sourceRepository } satisfies TryAppPreviewOutput;
  },
);
