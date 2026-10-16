import type { AppInstallStatus } from "@reintersect/database/generatedClient";
import { Array } from "effect";

export const LIVE_APP_INSTALL_STATUSES = [
  "Active",
  "AwaitingReconsent",
] as const satisfies ReadonlyArray<AppInstallStatus>;

export const isLiveAppInstall = (
  status: string,
): status is (typeof LIVE_APP_INSTALL_STATUSES)[number] =>
  Array.contains<string>(LIVE_APP_INSTALL_STATUSES, status);

export interface UsableAppInstall {
  readonly status: string;
  readonly app: { readonly archivedAt: Date | number | null } | undefined;
}

export const isUsableAppInstall = ({ status, app }: UsableAppInstall) =>
  isLiveAppInstall(status) && app !== undefined && app.archivedAt === null;
