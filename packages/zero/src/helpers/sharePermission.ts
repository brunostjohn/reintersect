import type { SharePermission } from "@reintersect/database/zero";

const SHARE_PERMISSION_RANK: Record<SharePermission, number> = {
  read: 0,
  readWrite: 1,
};

const SHARE_PERMISSIONS = Object.keys(SHARE_PERMISSION_RANK) as SharePermission[];

export const sharePermissionsAtLeast = (required: SharePermission): SharePermission[] =>
  SHARE_PERMISSIONS.filter(
    (permission) => SHARE_PERMISSION_RANK[permission] >= SHARE_PERMISSION_RANK[required],
  );

export const hasSharePermission = (permission: string, required: SharePermission): boolean => {
  const rank = SHARE_PERMISSION_RANK[permission as SharePermission] as number | undefined;

  return rank !== undefined && rank >= SHARE_PERMISSION_RANK[required];
};
