import type { AppInstallKind, AppInstallStatus } from "@reintersect/database/generatedClient";
import type { AppReleaseTarget, AppVersionAuthor } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  LIVE_APP_INSTALL_STATUSES,
  storedAppAccessGrants,
  widenedAppAccess,
} from "@reintersect/effect/services";
import { Array, Effect, HashMap, Option, pipe, Record } from "effect";
import { enqueueReconsentRequired } from "#apps/events/reconsent";

interface RolloutInstall {
  readonly id: string;
  readonly kind: AppInstallKind;
  readonly status: AppInstallStatus;
  readonly scopes: ReadonlyArray<string>;
  readonly versionId: string;
}

interface PlanInstallOptions {
  readonly install: RolloutInstall;
  readonly consented: ReadonlyArray<string>;
  readonly grants: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<string>;
}

type InstallPlan =
  | { readonly outcome: "move"; readonly id: string; readonly scopes: ReadonlyArray<string> }
  | { readonly outcome: "reconsent" | "keep"; readonly id: string };

export type AppInstallRolloutAudience =
  | { readonly kind: "allInstalls" }
  | { readonly kind: "devInstallOf"; readonly memberId: string }
  | { readonly kind: "noInstalls" };

export interface RollAppInstallsOptions {
  readonly appId: string;
  readonly versionId: string;
  readonly audience: AppInstallRolloutAudience;
  readonly grants: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<string>;
}

const NO_ROLLOUT = { updated: 0, awaitingReconsent: 0 };

export const rolloutAudienceOf = (
  target: AppReleaseTarget,
  author: AppVersionAuthor,
): AppInstallRolloutAudience => {
  if (target === "production") return { kind: "allInstalls" };
  if (author.kind === "githubOidc") return { kind: "noInstalls" };

  return { kind: "devInstallOf", memberId: author.memberId };
};

const planInstall = ({ install, consented, grants, scopes }: PlanInstallOptions): InstallPlan => {
  if (install.kind === "DevMember") return { outcome: "move", id: install.id, scopes };

  if (Array.isEmptyReadonlyArray(widenedAppAccess(consented, grants))) {
    return { outcome: "move", id: install.id, scopes: Array.intersection(install.scopes, scopes) };
  }

  return { outcome: install.status === "Active" ? "reconsent" : "keep", id: install.id };
};

export const rollAppInstalls = Effect.fn("apps.rollInstalls")(function* ({
  appId,
  versionId,
  audience,
  grants,
  scopes,
}: RollAppInstallsOptions) {
  const db = yield* PrismaService;

  if (audience.kind === "noInstalls") return NO_ROLLOUT;

  const installs = yield* db.appInstall.findMany({
    where: {
      appId,
      pinnedVersionId: null,
      status: { in: [...LIVE_APP_INSTALL_STATUSES] },
      ...(audience.kind === "devInstallOf"
        ? { kind: "DevMember" as const, memberId: audience.memberId }
        : {}),
    },
    select: { id: true, kind: true, status: true, scopes: true, versionId: true },
  });
  const priorVersions = yield* db.appVersion.findMany({
    where: { id: { in: Array.dedupe(Array.map(installs, (install) => install.versionId)) } },
    select: { id: true, manifest: true },
  });

  const consentedByVersion = HashMap.fromIterable(
    Array.map(
      priorVersions,
      (version) => [version.id, storedAppAccessGrants(version.manifest)] as const,
    ),
  );
  const plans = Array.map(installs, (install) =>
    planInstall({
      install,
      consented: pipe(
        HashMap.get(consentedByVersion, install.versionId),
        Option.getOrElse(() => Array.empty<string>()),
      ),
      grants,
      scopes,
    }),
  );
  const moves = Array.filterMap(plans, (plan) =>
    plan.outcome === "move" ? Option.some(plan) : Option.none(),
  );
  const reconsentIds = Array.filterMap(plans, (plan) =>
    plan.outcome === "reconsent" ? Option.some(plan.id) : Option.none(),
  );

  yield* Effect.forEach(
    Record.values(Array.groupBy(moves, (plan) => plan.scopes.join(" "))),
    (group) =>
      db.appInstall.updateMany({
        where: { id: { in: Array.map(group, (plan) => plan.id) } },
        data: { versionId, status: "Active", scopes: [...Array.headNonEmpty(group).scopes] },
      }),
    { discard: true },
  );
  yield* Effect.when(
    db.appInstall.updateMany({
      where: { id: { in: reconsentIds } },
      data: { status: "AwaitingReconsent" },
    }),
    () => Array.isNonEmptyReadonlyArray(reconsentIds),
  );
  yield* enqueueReconsentRequired({ installIds: reconsentIds, versionId });

  return { updated: moves.length, awaitingReconsent: reconsentIds.length };
});
