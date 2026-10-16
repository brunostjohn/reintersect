import type { InvocationActor, InvocationInstall } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  AppInvocationRejectedError,
  LIVE_APP_INSTALL_STATUSES,
} from "@reintersect/effect/services";
import { Effect } from "effect";

interface LoadInvocationInstallOptions {
  readonly actor: InvocationActor;
  readonly installId: string;
}

export const loadInvocationInstall = Effect.fn("appInvocations.loadInstall")(function* ({
  actor,
  installId,
}: LoadInvocationInstallOptions) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall.findFirst({
    where: {
      id: installId,
      organizationId: actor.orgId,
      status: { in: [...LIVE_APP_INSTALL_STATUSES] },
      app: { archivedAt: null },
      OR: [{ kind: "Workspace" }, { kind: "DevMember", memberId: actor.memberId }],
    },
    select: { id: true, appId: true, kind: true, version: { select: { manifest: true } } },
  });

  if (install === null) return yield* new AppInvocationRejectedError({ reason: "unavailable" });

  return {
    installId: install.id,
    appId: install.appId,
    workspaceId: actor.orgId,
    kind: install.kind,
    manifest: install.version.manifest,
  } satisfies InvocationInstall;
});

export const loadInstallOfInvocation = Effect.fn("appInvocations.loadInstallOfInvocation")(
  function* (installId: string) {
    const db = yield* PrismaService;

    const install = yield* db.appInstall.findUniqueOrThrow({
      where: { id: installId },
      select: {
        id: true,
        appId: true,
        kind: true,
        organizationId: true,
        version: { select: { manifest: true } },
      },
    });

    return {
      installId: install.id,
      appId: install.appId,
      workspaceId: install.organizationId,
      kind: install.kind,
      manifest: install.version.manifest,
    } satisfies InvocationInstall;
  },
);
