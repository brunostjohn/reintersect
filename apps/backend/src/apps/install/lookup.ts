import type { AppInstallKind } from "@reintersect/database/generatedClient";
import type { AppInstallKindWire } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { dbFailure } from "#apps/registry/access";

interface FindLiveInstallOptions {
  readonly appId: string;
  readonly organizationId: string;
  readonly kind: AppInstallKindWire;
  readonly memberId: string;
}

export const INSTALL_KIND_FROM_WIRE = {
  workspace: "Workspace",
  dev: "DevMember",
} as const satisfies Record<AppInstallKindWire, AppInstallKind>;

export const INSTALL_KIND_TO_WIRE = {
  Workspace: "workspace",
  DevMember: "dev",
} as const satisfies Record<AppInstallKind, AppInstallKindWire>;

export const INSTALL_STATUS_TO_WIRE = {
  Active: "active",
  AwaitingReconsent: "awaitingReconsent",
} as const;

export const findLiveInstall = Effect.fn("apps.install.findLive")(function* ({
  appId,
  organizationId,
  kind,
  memberId,
}: FindLiveInstallOptions) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall
    .findFirst({
      where: {
        appId,
        organizationId,
        kind: INSTALL_KIND_FROM_WIRE[kind],
        status: { not: "Revoked" },
        ...(kind === "dev" ? { memberId } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, version: { select: { number: true } } },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the install")));

  return Option.fromNullable(install);
});
