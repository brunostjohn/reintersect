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
    externalWorkspaceName: null,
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
    sourcePeer: null,
    appInstall: null,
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
    externalWorkspaceName: null,
    member: null,
    appStream: {
      id: streamId,
      name: streamName,
      avatarKey: null,
      avatarTransformedAt: null,
      avatarUrl: null,
      avatarToolkitSlug: null,
    },
    sourcePeer: null,
    appInstall: null,
  }) satisfies ActorIdentityRow;

interface ExternalActorRowOptions {
  readonly id: string;
  readonly displayName?: string;
  readonly avatarUrl?: string | null;
  readonly workspaceName?: string;
  readonly peerKind?: "reintersect" | "slack";
}

export const externalActorRow = ({
  id,
  displayName = "Aaron Boodman",
  avatarUrl = null,
  workspaceName = "Rocicorp",
  peerKind = "slack",
}: ExternalActorRowOptions) =>
  ({
    id,
    kind: "external",
    displayName,
    avatarUrl,
    externalWorkspaceName: workspaceName,
    member: null,
    appStream: null,
    sourcePeer: { id: `peer-${id}`, kind: peerKind, displayName: workspaceName, avatarUrl: null },
    appInstall: null,
  }) satisfies ActorIdentityRow;

interface InstalledAppActorRowOptions {
  readonly id: string;
  readonly appId?: string;
  readonly name?: string;
  readonly iconAssetId?: string | null;
}

export const installedAppActorRow = ({
  id,
  appId = `app-${id}`,
  name = "Acme Deploys",
  iconAssetId = null,
}: InstalledAppActorRowOptions) =>
  ({
    id,
    kind: "app",
    displayName: name,
    avatarUrl: null,
    externalWorkspaceName: null,
    member: null,
    appStream: null,
    sourcePeer: null,
    appInstall: { app: { id: appId, name, slug: "acme-deploys", iconAssetId } },
  }) satisfies ActorIdentityRow;
