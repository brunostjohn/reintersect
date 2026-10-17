export type AppAvatar =
  | { readonly kind: "toolkit"; readonly slug: string }
  | {
      readonly kind: "image";
      readonly url: string;
      readonly imageTransformedAt?: number | null;
    }
  | { readonly kind: "glyph" };

export type ExternalAvatar =
  | { readonly kind: "image"; readonly url: string }
  | { readonly kind: "initials" };

export type ExternalPeerKind = "reintersect" | "slack" | "discord";

export interface ActorUser {
  readonly id?: string | null;
  readonly name?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface ActorSource {
  readonly id: string;
  readonly kind: "member" | "app" | "imported" | "agent" | "external";
  readonly displayName?: string | null;
  readonly avatarUrl?: string | null;
  readonly externalWorkspaceName?: string | null;
  readonly member?: {
    readonly id: string;
    readonly userId?: string | null;
    readonly subtitle?: string | null;
    readonly user?: ActorUser | null;
  } | null;
  readonly appStream?: {
    readonly id: string;
    readonly name: string;
    readonly avatarKey?: string | null;
    readonly avatarTransformedAt?: number | null;
    readonly avatarUrl?: string | null;
    readonly avatarToolkitSlug?: string | null;
    readonly revokedAt?: number | null;
  } | null;
  readonly sourcePeer?: {
    readonly kind: ExternalPeerKind;
    readonly displayName: string;
    readonly avatarUrl?: string | null;
  } | null;
  readonly appInstall?: {
    readonly app?: {
      readonly id: string;
      readonly name: string;
      readonly iconAssetId?: string | null;
      readonly iconTransformedAt?: number | null;
    } | null;
  } | null;
}

export interface MemberIdentity {
  readonly kind: "member";
  readonly id: string;
  readonly name: string | undefined;
  readonly subtitle: string | null;
  readonly avatarId: string;
  readonly user: ActorUser | null;
  readonly href: string;
}

export interface AppIdentity {
  readonly kind: "app";
  readonly id: string;
  readonly name: string;
  readonly subtitle: string | null;
  readonly avatarId: string;
  readonly avatar: AppAvatar;
  readonly streamId: string | null;
  readonly streamName: string | null;
  readonly appId: string | null;
  readonly revoked: boolean;
  readonly href: string | undefined;
}

export interface ImportedIdentity {
  readonly kind: "imported";
  readonly id: string;
  readonly name: string | undefined;
  readonly subtitle: null;
  readonly avatarId: string;
  readonly avatar: AppAvatar;
  readonly href: undefined;
}

export interface AgentIdentity {
  readonly kind: "agent";
  readonly id: string;
  readonly name: string;
  readonly subtitle: null;
  readonly avatarId: string;
  readonly href: undefined;
}

export interface ExternalIdentity {
  readonly kind: "external";
  readonly id: string;
  readonly name: string;
  readonly subtitle: string | null;
  readonly avatarId: string;
  readonly avatar: ExternalAvatar;
  readonly workspaceName: string | null;
  readonly peerKind: ExternalPeerKind | null;
  readonly href: undefined;
}

export type ActorIdentity =
  | MemberIdentity
  | AppIdentity
  | ImportedIdentity
  | AgentIdentity
  | ExternalIdentity;

export interface ActorIdentityOptions {
  readonly fallbackId: string;
  readonly teamSlug?: string;
}
