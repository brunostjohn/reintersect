import type { Prisma } from "../generatedClient/client";

export const ACTOR_IDENTITY_SELECT = {
  id: true,
  kind: true,
  displayName: true,
  avatarUrl: true,
  externalWorkspaceName: true,
  member: {
    select: {
      id: true,
      userId: true,
      organizationId: true,
      user: {
        select: {
          firstName: true,
          lastName: true,
          name: true,
          image: true,
          imageTransformedAt: true,
        },
      },
    },
  },
  appStream: {
    select: {
      id: true,
      name: true,
      avatarKey: true,
      avatarTransformedAt: true,
      avatarUrl: true,
      avatarToolkitSlug: true,
    },
  },
  sourcePeer: {
    select: { id: true, kind: true, displayName: true, avatarUrl: true },
  },
  appInstall: {
    select: { app: { select: { id: true, name: true, slug: true, iconAssetId: true } } },
  },
} satisfies Prisma.ActorSelect;

export type ActorIdentityRow = Prisma.ActorGetPayload<{ select: typeof ACTOR_IDENTITY_SELECT }>;
