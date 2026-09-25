import type { Prisma } from "../generatedClient/client";

export const ACTOR_IDENTITY_SELECT = {
  id: true,
  kind: true,
  displayName: true,
  avatarUrl: true,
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
    select: { id: true, name: true, avatarKey: true, avatarUrl: true, avatarToolkitSlug: true },
  },
} satisfies Prisma.ActorSelect;

export type ActorIdentityRow = Prisma.ActorGetPayload<{ select: typeof ACTOR_IDENTITY_SELECT }>;
