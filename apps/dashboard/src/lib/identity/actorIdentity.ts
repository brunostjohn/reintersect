import type {
  ActorIdentity,
  ActorIdentityOptions,
  ActorSource,
  AgentIdentity,
  AppAvatar,
  AppIdentity,
  ExternalAvatar,
  ExternalIdentity,
  ImportedIdentity,
  MemberIdentity,
} from "./types";
import { externalAuthorSubtitle } from "@reintersect/connect-svelte/externalAuthor";
import { m } from "@reintersect/copy/messages";
import {
  ActorAvatar,
  actorIdentity as resolveActorIdentity,
  appStreamAvatar as resolveAppStreamAvatar,
  userDisplayName,
} from "@reintersect/effect/clientUtils";
import { appStreamsPath, personPath } from "@reintersect/effect/schema";
import { Array, Match, Option, pipe, String } from "effect";
import { wrapApollo } from "$lib/utils";

export type {
  ActorIdentity,
  ActorIdentityOptions,
  ActorSource,
  ActorUser,
  AgentIdentity,
  AppAvatar,
  AppIdentity,
  ExternalAvatar,
  ExternalIdentity,
  ExternalPeerKind,
  ImportedIdentity,
  MemberIdentity,
} from "./types";

const GLYPH_AVATAR: AppAvatar = { kind: "glyph" };

const imageAvatar = (url: string | undefined, imageTransformedAt?: number | null): AppAvatar =>
  pipe(
    Option.fromNullable(url),
    Option.match({
      onNone: () => GLYPH_AVATAR,
      onSome: (resolved) => ({
        kind: "image",
        url: resolved,
        ...(imageTransformedAt == null ? {} : { imageTransformedAt }),
      }),
    }),
  );

type StoredAvatarSource = Pick<ActorSource, "appInstall" | "appStream">;

const storedAvatarTransformedAt = (key: string, source: StoredAvatarSource) =>
  pipe(
    [
      {
        image: source.appInstall?.app?.iconAssetId,
        transformedAt: source.appInstall?.app?.iconTransformedAt,
      },
      { image: source.appStream?.avatarKey, transformedAt: source.appStream?.avatarTransformedAt },
    ],
    Array.findFirst(({ image, transformedAt }) =>
      image?.trim() === key ? Option.fromNullable(transformedAt) : Option.none(),
    ),
    Option.getOrUndefined,
  );

const appAvatar = (avatar: Option.Option<ActorAvatar>, source: StoredAvatarSource = {}) =>
  Option.match(avatar, {
    onNone: () => GLYPH_AVATAR,
    onSome: ActorAvatar.$match({
      StorageKey: ({ key }) => imageAvatar(wrapApollo(key), storedAvatarTransformedAt(key, source)),
      Url: ({ url }) => imageAvatar(url),
      Toolkit: ({ slug }): AppAvatar => ({ kind: "toolkit", slug }),
    }),
  });

export const appStreamAvatar = (stream: NonNullable<ActorSource["appStream"]>) =>
  appAvatar(resolveAppStreamAvatar(stream), { appStream: stream });

const unloadedMember = (fallbackId: string): MemberIdentity => ({
  kind: "member",
  id: fallbackId,
  name: undefined,
  subtitle: null,
  avatarId: fallbackId,
  user: null,
  href: personPath({ personId: fallbackId }),
});

const memberIdentity = (source: ActorSource): MemberIdentity => {
  const resolved = resolveActorIdentity(source);
  const avatarId = Option.getOrElse(resolved.memberId, () => source.id);

  return {
    kind: "member",
    id: source.id,
    name: source.member?.user
      ? userDisplayName(source.member.user, m.common_labels_member())
      : undefined,
    subtitle: source.member?.subtitle ?? null,
    avatarId,
    user: source.member?.user ?? null,
    href: personPath({ personId: avatarId }),
  };
};

const appIdentity = (source: ActorSource, teamSlug: string | undefined): AppIdentity => {
  const resolved = resolveActorIdentity(
    source.appInstall?.app == null ? source : { ...source, appStream: null },
  );
  const streamId = source.appStream?.id ?? null;
  const streamName = source.appStream?.name ?? null;

  return {
    kind: "app",
    id: source.id,
    name: resolved.name,
    subtitle: pipe(
      Option.fromNullable(streamName),
      Option.map(String.trim),
      Option.filter((name) => String.isNonEmpty(name) && name !== resolved.name),
      Option.getOrNull,
    ),
    avatarId: source.id,
    avatar: appAvatar(resolved.avatar, source),
    streamId,
    streamName,
    appId: Option.getOrNull(Option.map(resolved.app, (app) => app.id)),
    revoked: source.appStream?.revokedAt != null,
    href:
      teamSlug === undefined || streamId === null
        ? undefined
        : appStreamsPath({ teamSlug, streamId }),
  };
};

const importedIdentity = (source: ActorSource): ImportedIdentity => {
  const resolved = resolveActorIdentity(source);

  return {
    kind: "imported",
    id: source.id,
    name: source.displayName?.trim() || undefined,
    subtitle: null,
    avatarId: source.id,
    avatar: appAvatar(resolved.avatar),
    href: undefined,
  };
};

const agentIdentity = (source: ActorSource): AgentIdentity => ({
  kind: "agent",
  id: source.id,
  name: m.common_labels_reintersect(),
  subtitle: null,
  avatarId: source.id,
  href: undefined,
});

const INITIALS_AVATAR: ExternalAvatar = { kind: "initials" };

const externalAvatar = (avatar: Option.Option<ActorAvatar>) =>
  Option.match(avatar, {
    onNone: () => INITIALS_AVATAR,
    onSome: ActorAvatar.$match({
      StorageKey: ({ key }): ExternalAvatar =>
        pipe(
          Option.fromNullable(wrapApollo(key)),
          Option.match({
            onNone: () => INITIALS_AVATAR,
            onSome: (url) => ({ kind: "image", url }),
          }),
        ),
      Url: ({ url }): ExternalAvatar => ({ kind: "image", url }),
      Toolkit: () => INITIALS_AVATAR,
    }),
  });

const externalIdentity = (source: ActorSource): ExternalIdentity => {
  const resolved = resolveActorIdentity(source);
  const origin = Option.getOrNull(resolved.external);

  return {
    kind: "external",
    id: source.id,
    name: resolved.name,
    subtitle: pipe(resolved.external, Option.map(externalAuthorSubtitle), Option.getOrNull),
    avatarId: source.id,
    avatar: externalAvatar(resolved.avatar),
    workspaceName: origin?.workspaceName ?? null,
    peerKind: origin?.peerKind ?? null,
    href: undefined,
  };
};

export const actorIdentity = (
  actor: ActorSource | null | undefined,
  { fallbackId, teamSlug }: ActorIdentityOptions,
): ActorIdentity =>
  pipe(
    Option.fromNullable(actor),
    Option.filter(
      (source) =>
        (source.kind === "member" && source.member != null) ||
        (source.kind === "app" && (source.appStream != null || source.appInstall?.app != null)) ||
        source.kind === "imported" ||
        source.kind === "agent" ||
        source.kind === "external",
    ),
    Option.match({
      onNone: () => unloadedMember(fallbackId),
      onSome: (source) =>
        Match.value(source.kind).pipe(
          Match.when("member", (): ActorIdentity => memberIdentity(source)),
          Match.when("app", (): ActorIdentity => appIdentity(source, teamSlug)),
          Match.when("imported", (): ActorIdentity => importedIdentity(source)),
          Match.when("agent", (): ActorIdentity => agentIdentity(source)),
          Match.when("external", (): ActorIdentity => externalIdentity(source)),
          Match.exhaustive,
        ),
    }),
  );

export const isOwnedBy = (
  authorId: string | null | undefined,
  memberId: string | null | undefined,
) => authorId != null && memberId != null && authorId === memberId;

export const actorAvatarUrl = (
  avatar: AppAvatar | ExternalAvatar,
  toolkitLogoUrl: (slug: string) => string | undefined,
) =>
  Match.value(avatar).pipe(
    Match.when({ kind: "image" }, ({ url }): string | undefined => url),
    Match.when({ kind: "toolkit" }, ({ slug }) => toolkitLogoUrl(slug)),
    Match.when({ kind: "glyph" }, () => undefined),
    Match.when({ kind: "initials" }, () => undefined),
    Match.exhaustive,
  );
