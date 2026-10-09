import type { Prisma } from "@reintersect/database/generatedClient";

export interface WorkspaceRevokeScope {
  readonly organizationId: string;
  readonly sharedBefore: Date;
}

export const revokedLinksWhere = ({ organizationId, sharedBefore }: WorkspaceRevokeScope) =>
  ({ organizationId, createdAt: { lte: sharedBefore } }) satisfies Prisma.PublicLinkWhereInput;

export const revokedRecapsWhere = ({ organizationId, sharedBefore }: WorkspaceRevokeScope) =>
  ({
    organizationId,
    recapShareToken: { not: null },
    OR: [{ recapSharedAt: null }, { recapSharedAt: { lte: sharedBefore } }],
  }) satisfies Prisma.CallWhereInput;
