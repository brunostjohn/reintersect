import type { AppInstallKindWire, ConsentContext, LinkedApp } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { dbFailure, isWorkspaceManager, requireAppsAccess } from "#apps/registry/access";
import { AppNotInstallableError } from "./errors";

interface InstallTargetOptions {
  readonly app: Pick<LinkedApp, "id" | "organizationId" | "ownerMemberId" | "distribution">;
  readonly kind: AppInstallKindWire;
  readonly consent: ConsentContext;
}

export const requireConsentContext = Effect.gen(function* () {
  const db = yield* PrismaService;

  const current = yield* requireAppsAccess;
  const member = yield* db.member
    .findUnique({ where: { id: current.member.id }, select: { role: true, deactivated: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the member")));

  return {
    current,
    manager: member !== null && !member.deactivated && isWorkspaceManager(member),
  } satisfies ConsentContext;
});

export const assertInstallable = ({ app, kind, consent }: InstallTargetOptions) => {
  const sameWorkspace = app.organizationId === consent.current.org.id;

  if (kind === "dev" && !sameWorkspace) {
    return Effect.fail(new AppNotInstallableError({ appId: app.id, reason: "dev-unavailable" }));
  }

  if (app.distribution === "Private" && !sameWorkspace) {
    return Effect.fail(new AppNotInstallableError({ appId: app.id, reason: "private" }));
  }

  return Effect.void;
};

export const canApproveInstall = ({ app, kind, consent }: InstallTargetOptions) =>
  kind === "workspace"
    ? consent.manager
    : app.organizationId === consent.current.org.id &&
      (app.ownerMemberId === consent.current.member.id || consent.manager);
