import type {
  AppCircleInvitation,
  AppCircleReach,
  AppInstallNotifyOptions,
  AppInstallReachOptions,
  AppReachInstall,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option } from "effect";
import { APP_CIRCLE_INVITATION } from "./constants";
import { appMayNotify, appReachesCircle } from "./policy";

const REACH_INSTALL_SELECT = {
  id: true,
  kind: true,
  memberId: true,
  app: { select: { system: true } },
} as const;

const installsOfKind = (installs: ReadonlyArray<AppReachInstall>, kind: AppReachInstall["kind"]) =>
  Array.filter(installs, (install) => install.kind === kind);

const circleDevelopers = Effect.fn("appReach.circleDevelopers")(function* (
  circleId: string,
  installs: ReadonlyArray<AppReachInstall>,
) {
  const db = yield* PrismaService;

  const memberIds = Array.dedupe(
    Array.filterMap(installsOfKind(installs, "DevMember"), ({ memberId }) =>
      Option.fromNullable(memberId),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(memberIds)) return HashSet.empty<string>();

  const memberships = yield* db.teamMember.findMany({
    where: {
      teamId: circleId,
      memberId: { in: memberIds },
      disabled: false,
      member: { deactivated: false },
    },
    select: { memberId: true },
  });

  return HashSet.fromIterable(Array.map(memberships, ({ memberId }) => memberId));
});

const circleInvitations = Effect.fn("appReach.circleInvitations")(function* (
  circleId: string,
  installs: ReadonlyArray<AppReachInstall>,
) {
  const db = yield* PrismaService;

  const installIds = Array.map(installsOfKind(installs, "Workspace"), ({ id }) => id);

  if (!Array.isNonEmptyReadonlyArray(installIds)) return HashSet.empty<string>();

  const invitations = yield* db.appEventSubscription.findMany({
    where: { type: APP_CIRCLE_INVITATION, teamId: circleId, installId: { in: installIds } },
    select: { installId: true },
  });

  return HashSet.fromIterable(Array.map(invitations, ({ installId }) => installId));
});

export const loadAppCircleReach = Effect.fn("appReach.loadCircle")(function* (
  circleId: string,
  installs: ReadonlyArray<AppReachInstall>,
) {
  const developers = yield* circleDevelopers(circleId, installs);
  const invited = yield* circleInvitations(circleId, installs);

  return { developers, invited } satisfies AppCircleReach;
});

export const loadAppReachInstall = Effect.fn("appReach.loadInstall")(function* (installId: string) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall.findUnique({
    where: { id: installId },
    select: REACH_INSTALL_SELECT,
  });

  return Option.map(Option.fromNullable(install), ({ app, ...reacher }) => ({
    ...reacher,
    system: app.system,
  }));
});

export const appInstallReachesCircle = Effect.fn("appReach.installReachesCircle")(function* ({
  installId,
  circle,
}: AppInstallReachOptions) {
  const install = yield* loadAppReachInstall(installId);

  if (Option.isNone(install)) return false;

  const reach = yield* loadAppCircleReach(circle.id, [install.value]);

  return appReachesCircle(circle, reach)(install.value);
});

export const appInstallMayNotify = Effect.fn("appReach.installMayNotify")(function* ({
  installId,
  memberId,
}: AppInstallNotifyOptions) {
  const install = yield* loadAppReachInstall(installId);

  return Option.exists(install, (loaded) => appMayNotify(loaded)(memberId));
});

export const recordAppCircleInvitations = Effect.fn("appReach.recordInvitations")(function* (
  invitations: ReadonlyArray<AppCircleInvitation>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(invitations)) return;

  yield* db.appEventSubscription.createMany({
    data: Array.map(invitations, ({ installId, circleId }) => ({
      installId,
      type: APP_CIRCLE_INVITATION,
      teamId: circleId,
    })),
    skipDuplicates: true,
  });
});
