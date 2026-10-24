import type { AppCircleReach, AppReachCircle, AppReachInstall } from "./types";
import { HashSet, Match, Option } from "effect";

const developerSees = (install: AppReachInstall, reach: AppCircleReach) =>
  Option.exists(Option.fromNullable(install.memberId), (memberId) =>
    HashSet.has(reach.developers, memberId),
  );

export const appReachesCircle =
  (circle: AppReachCircle, reach: AppCircleReach) => (install: AppReachInstall) =>
    install.system === true ||
    (!circle.external &&
      Match.value(install.kind).pipe(
        Match.when(
          "Workspace",
          () => circle.visibility === "public" || HashSet.has(reach.invited, install.id),
        ),
        Match.when("DevMember", () => developerSees(install, reach)),
        Match.exhaustive,
      ));

export const appMayNotify = (install: AppReachInstall) => (memberId: string) =>
  Match.value(install.kind).pipe(
    Match.when("Workspace", () => true),
    Match.when("DevMember", () => install.memberId === memberId),
    Match.exhaustive,
  );
