import type { LoadedPublishRequest } from "./view";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option } from "effect";
import { configuredInstallKeys } from "#apps/install/config";
import { findLiveInstall } from "#apps/install/lookup";
import { dbFailure } from "#apps/registry/access";

const INSTALL_TO_WIRE = {
  Active: "active",
  AwaitingReconsent: "awaitingReconsent",
  Suspended: "suspended",
  Revoked: "none",
} as const;

export const personName = Effect.fn("apps.publishRequests.personName")(function* (
  memberId: string,
) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findUnique({
      where: { id: memberId },
      select: { user: { select: { name: true, firstName: true, lastName: true } } },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the member")));
  const parts = Array.filter(
    [member?.user.firstName ?? "", member?.user.lastName ?? ""],
    (part) => part.length > 0,
  );

  return {
    memberId,
    name: Array.isNonEmptyReadonlyArray(parts) ? Array.join(parts, " ") : (member?.user.name ?? ""),
  };
});

export const baselineVersion = Effect.fn("apps.publishRequests.baseline")(function* (
  request: LoadedPublishRequest,
) {
  const db = yield* PrismaService;

  const baseline = yield* db.appVersion
    .findFirst({
      where:
        request.status === "Pending"
          ? { appId: request.app.id, status: "Published" }
          : {
              appId: request.app.id,
              status: { in: ["Published", "Superseded"] },
              createdAt: { lte: request.createdAt },
            },
      orderBy: { number: "desc" },
      select: { id: true, number: true, manifest: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the published version")));

  return Option.fromNullable(baseline);
});

export const missingProductionEnv = Effect.fn("apps.publishRequests.missingEnv")(function* (
  request: LoadedPublishRequest,
  required: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (request.app.hosting !== "Hosted") return [];

  const stored = yield* db.appEnvVar
    .findMany({
      where: { appId: request.app.id, environment: "Production" },
      select: { key: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the app environment")));
  const configured = HashSet.fromIterable(Array.map(stored, ({ key }) => key));

  return Array.filter(required, (key) => !HashSet.has(configured, key));
});

export const liveWorkspaceInstall = (request: LoadedPublishRequest) =>
  findLiveInstall({
    appId: request.app.id,
    organizationId: request.app.organizationId,
    kind: "workspace",
    memberId: request.requestedByMemberId,
  });

export const workspaceInstallOf = Effect.fn("apps.publishRequests.workspaceInstall")(function* (
  request: LoadedPublishRequest,
) {
  const live = yield* liveWorkspaceInstall(request);
  const configuredKeys = yield* configuredInstallKeys(Option.map(live, ({ id }) => id));

  return {
    status: Option.match(live, {
      onNone: () => "none" as const,
      onSome: ({ status }) => INSTALL_TO_WIRE[status],
    }),
    configuredKeys,
  };
});
