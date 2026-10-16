import type { WorkspaceAppInstallsResult } from "@reintersect/zero";

export type WorkspaceAppInstall = WorkspaceAppInstallsResult[number];

export interface InstallStatusRow {
  readonly status: WorkspaceAppInstall["status"];
  readonly createdAt: number;
  readonly deliveryDisabledAt: number | null;
  readonly version?: { readonly number: number } | null;
  readonly installedByMember?: { readonly user?: { readonly name: string } | null } | null;
}
