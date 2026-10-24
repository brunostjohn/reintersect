import type { AppInstallKind, TeamVisibility } from "@reintersect/database/generatedClient";
import type { HashSet } from "effect";

export interface AppReachInstall {
  readonly id: string;
  readonly kind: AppInstallKind;
  readonly memberId: string | null;
  readonly system?: boolean;
}

export interface AppReachCircle {
  readonly id: string;
  readonly visibility: TeamVisibility;
  readonly external: boolean;
}

export interface AppCircleReach {
  readonly developers: HashSet.HashSet<string>;
  readonly invited: HashSet.HashSet<string>;
}

export interface AppCircleInvitation {
  readonly installId: string;
  readonly circleId: string;
}

export interface AppInstallReachOptions {
  readonly installId: string;
  readonly circle: AppReachCircle;
}

export interface AppInstallNotifyOptions {
  readonly installId: string;
  readonly memberId: string;
}
