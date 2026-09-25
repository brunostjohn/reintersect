import type { ActorIdentityRow } from "@reintersect/database";

interface MemberActorRowOptions {
  readonly id: string;
  readonly userId?: string;
  readonly organizationId?: string;
  readonly user?: Partial<NonNullable<ActorIdentityRow["member"]>["user"]>;
}

export const memberActorRow = ({
  id,
  userId = `user-${id}`,
  organizationId = "org-1",
  user = {},
}: MemberActorRowOptions) =>
  ({
    id,
    kind: "member",
    displayName: null,
    avatarUrl: null,
    member: {
      id,
      userId,
      organizationId,
      user: {
        firstName: null,
        lastName: null,
        name: "",
        image: null,
        imageTransformedAt: null,
        ...user,
      },
    },
    appStream: null,
  }) satisfies ActorIdentityRow;

interface AppActorRowOptions {
  readonly id: string;
  readonly streamId?: string;
  readonly streamName?: string;
  readonly displayName?: string | null;
  readonly avatarUrl?: string | null;
}

export const appActorRow = ({
  id,
  streamId = `stream-${id}`,
  streamName = "GitHub",
  displayName = null,
  avatarUrl = null,
}: AppActorRowOptions) =>
  ({
    id,
    kind: "app",
    displayName,
    avatarUrl,
    member: null,
    appStream: {
      id: streamId,
      name: streamName,
      avatarKey: null,
      avatarUrl: null,
      avatarToolkitSlug: null,
    },
  }) satisfies ActorIdentityRow;
