import { Data, Match, Option, pipe, String } from "effect";
import { CIRCLE_AGENT_DISPLAY_NAME } from "#schema/circleAgent";
import { profileName, UNKNOWN_MEMBER_NAME, userDisplayName } from "#utils/userDisplayName";

export type ActorAvatar = Data.TaggedEnum<{
  StorageKey: { readonly key: string };
  Url: { readonly url: string };
  Toolkit: { readonly slug: string };
}>;

export const ActorAvatar = Data.taggedEnum<ActorAvatar>();

interface ActorUserSource {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
  readonly image?: string | null;
}

interface ActorMemberSource {
  readonly id: string;
  readonly userId?: string | null;
  readonly user?: ActorUserSource | null;
}

interface AppStreamAvatarSource {
  readonly avatarKey?: string | null;
  readonly avatarUrl?: string | null;
  readonly avatarToolkitSlug?: string | null;
}

interface ActorAppStreamSource extends AppStreamAvatarSource {
  readonly id: string;
  readonly name: string;
}

interface ActorAppSource {
  readonly id: string;
  readonly name: string;
  readonly iconAssetId?: string | null;
}

interface ActorAppInstallSource {
  readonly app?: ActorAppSource | null;
}

export type ActorIdentityKind = "member" | "app" | "imported" | "agent" | "external";

export type ActorPeerKind = "reintersect" | "slack" | "discord";

interface ActorSourcePeerSource {
  readonly kind: ActorPeerKind;
  readonly displayName: string;
  readonly avatarUrl?: string | null;
}

export interface ActorIdentitySource {
  readonly id: string;
  readonly kind: ActorIdentityKind;
  readonly displayName?: string | null;
  readonly avatarUrl?: string | null;
  readonly externalWorkspaceName?: string | null;
  readonly member?: ActorMemberSource | null;
  readonly appStream?: ActorAppStreamSource | null;
  readonly appInstall?: ActorAppInstallSource | null;
  readonly sourcePeer?: ActorSourcePeerSource | null;
}

export interface ActorExternalOrigin {
  readonly workspaceName: string;
  readonly peerKind: ActorPeerKind;
}

export interface ActorIdentity {
  readonly id: string;
  readonly kind: ActorIdentityKind;
  readonly memberId: Option.Option<string>;
  readonly userId: Option.Option<string>;
  readonly name: string;
  readonly firstName: string;
  readonly avatar: Option.Option<ActorAvatar>;
  readonly appStream: Option.Option<{ readonly id: string; readonly name: string }>;
  readonly app: Option.Option<{ readonly id: string; readonly name: string }>;
  readonly external: Option.Option<ActorExternalOrigin>;
}

const trimmedNonEmpty = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

export const appStreamAvatar = (stream: AppStreamAvatarSource) =>
  Option.firstSomeOf([
    pipe(
      trimmedNonEmpty(stream.avatarKey),
      Option.map((key) => ActorAvatar.StorageKey({ key })),
    ),
    pipe(
      trimmedNonEmpty(stream.avatarUrl),
      Option.map((url) => ActorAvatar.Url({ url })),
    ),
    pipe(
      trimmedNonEmpty(stream.avatarToolkitSlug),
      Option.map((slug) => ActorAvatar.Toolkit({ slug })),
    ),
  ]);

const appStreamIdentity = (
  actor: ActorIdentitySource,
  appStream: ActorAppStreamSource,
): ActorIdentity => {
  const name = pipe(
    trimmedNonEmpty(actor.displayName),
    Option.getOrElse(() => appStream.name),
  );

  return {
    id: actor.id,
    kind: actor.kind,
    memberId: Option.none(),
    userId: Option.none(),
    name,
    firstName: name,
    avatar: pipe(
      trimmedNonEmpty(actor.avatarUrl),
      Option.map((url) => ActorAvatar.Url({ url })),
      Option.orElse(() => appStreamAvatar(appStream)),
    ),
    appStream: Option.some({ id: appStream.id, name: appStream.name }),
    app: Option.none(),
    external: Option.none(),
  };
};

const installedAppIdentity = (actor: ActorIdentitySource): ActorIdentity => {
  const app = Option.getOrThrowWith(
    Option.fromNullable(actor.appInstall?.app),
    () => new Error(`App actor ${actor.id} has no app stream or app install row`),
  );

  return {
    id: actor.id,
    kind: actor.kind,
    memberId: Option.none(),
    userId: Option.none(),
    name: app.name,
    firstName: app.name,
    avatar: pipe(
      trimmedNonEmpty(app.iconAssetId),
      Option.map((key) => ActorAvatar.StorageKey({ key })),
    ),
    appStream: Option.none(),
    app: Option.some({ id: app.id, name: app.name }),
    external: Option.none(),
  };
};

export const actorIdentity = (actor: ActorIdentitySource): ActorIdentity =>
  Match.value(actor.kind).pipe(
    Match.when("member", () => {
      const member = Option.getOrThrowWith(
        Option.fromNullable(actor.member),
        () => new Error(`Member actor ${actor.id} has no member row`),
      );
      const name = userDisplayName(member.user);

      return {
        id: actor.id,
        kind: actor.kind,
        memberId: Option.some(member.id),
        userId: Option.fromNullable(member.userId),
        name,
        firstName: profileName({ firstName: member.user?.firstName }, name),
        avatar: pipe(
          trimmedNonEmpty(member.user?.image),
          Option.map((key) => ActorAvatar.StorageKey({ key })),
        ),
        appStream: Option.none(),
        app: Option.none(),
        external: Option.none(),
      };
    }),
    Match.when("app", () =>
      Option.match(Option.fromNullable(actor.appStream), {
        onSome: (appStream) => appStreamIdentity(actor, appStream),
        onNone: () => installedAppIdentity(actor),
      }),
    ),
    Match.when("imported", () => {
      const name = pipe(
        trimmedNonEmpty(actor.displayName),
        Option.getOrElse(() => UNKNOWN_MEMBER_NAME),
      );

      return {
        id: actor.id,
        kind: actor.kind,
        memberId: Option.none(),
        userId: Option.none(),
        name,
        firstName: name,
        avatar: pipe(
          trimmedNonEmpty(actor.avatarUrl),
          Option.map((url) => ActorAvatar.Url({ url })),
        ),
        appStream: Option.none(),
        app: Option.none(),
        external: Option.none(),
      };
    }),
    Match.when("external", () => {
      const name = pipe(
        trimmedNonEmpty(actor.displayName),
        Option.getOrElse(() => UNKNOWN_MEMBER_NAME),
      );

      return {
        id: actor.id,
        kind: actor.kind,
        memberId: Option.none(),
        userId: Option.none(),
        name,
        firstName: name,
        avatar: pipe(
          trimmedNonEmpty(actor.avatarUrl),
          Option.map((url) => ActorAvatar.Url({ url })),
        ),
        appStream: Option.none(),
        app: Option.none(),
        external: pipe(
          Option.fromNullable(actor.sourcePeer),
          Option.map((peer) => ({
            workspaceName: pipe(
              trimmedNonEmpty(actor.externalWorkspaceName),
              Option.getOrElse(() => peer.displayName),
            ),
            peerKind: peer.kind,
          })),
        ),
      };
    }),
    Match.when("agent", () => {
      const name = pipe(
        trimmedNonEmpty(actor.displayName),
        Option.getOrElse(() => CIRCLE_AGENT_DISPLAY_NAME),
      );

      return {
        id: actor.id,
        kind: actor.kind,
        memberId: Option.none(),
        userId: Option.none(),
        name,
        firstName: name,
        avatar: Option.none(),
        appStream: Option.none(),
        app: Option.none(),
        external: Option.none(),
      };
    }),
    Match.exhaustive,
  );

export const hasActorIdentitySource = (actor: ActorIdentitySource) =>
  Match.value(actor.kind).pipe(
    Match.when("member", () => actor.member !== null && actor.member !== undefined),
    Match.when("app", () => actor.appStream != null || actor.appInstall?.app != null),
    Match.when("imported", () => true),
    Match.when("agent", () => true),
    Match.when("external", () => true),
    Match.exhaustive,
  );

export const actorDisplayName = (
  actor: ActorIdentitySource | null | undefined,
  fallback = UNKNOWN_MEMBER_NAME,
) =>
  pipe(
    Option.fromNullable(actor),
    Option.filter(hasActorIdentitySource),
    Option.map((source) =>
      Match.value(source.kind).pipe(
        Match.when("member", () => userDisplayName(source.member?.user, fallback)),
        Match.when("imported", () =>
          Option.getOrElse(trimmedNonEmpty(source.displayName), () => fallback),
        ),
        Match.orElse(() => actorIdentity(source).name),
      ),
    ),
    Option.getOrElse(() => fallback),
  );
