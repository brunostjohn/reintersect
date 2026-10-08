import type { ActorIdentitySource, ActorPeerKind } from "@reintersect/effect/clientUtils";
import { externalAuthorSubtitle } from "@reintersect/connect-svelte/externalAuthor";
import {
  ActorAvatar,
  actorIdentity,
  hasActorIdentitySource,
} from "@reintersect/effect/clientUtils";
import { Array, Option, pipe, String } from "effect";
import { wrapApollo } from "@/lib/apolloCdn";

export interface ExternalAuthor {
  id: string;
  name: string;
  avatarUrl: string | undefined;
  workspaceName: string | null;
  peerKind: ActorPeerKind | null;
  subtitle: string | null;
}

const externalAvatarUrl = (avatar: Option.Option<ActorAvatar>) =>
  pipe(
    avatar,
    Option.flatMap(
      ActorAvatar.$match({
        StorageKey: ({ key }) => Option.fromNullable(wrapApollo(key)),
        Toolkit: () => Option.none<string>(),
        Url: ({ url }) => Option.some(url),
      }),
    ),
    Option.getOrUndefined,
  );

export const externalAuthor = (source: ActorIdentitySource | null | undefined) =>
  pipe(
    Option.fromNullable(source),
    Option.filter((actor) => actor.kind === "external" && hasActorIdentitySource(actor)),
    Option.map(actorIdentity),
    Option.map(
      (identity): ExternalAuthor => ({
        avatarUrl: externalAvatarUrl(identity.avatar),
        id: identity.id,
        name: identity.name,
        peerKind: Option.getOrNull(Option.map(identity.external, ({ peerKind }) => peerKind)),
        subtitle: Option.getOrNull(Option.map(identity.external, externalAuthorSubtitle)),
        workspaceName: Option.getOrNull(
          Option.map(identity.external, ({ workspaceName }) => workspaceName),
        ),
      }),
    ),
  );

export const externalInitials = (name: string) =>
  pipe(
    String.split(name.trim(), /\s+/u),
    Array.filter(String.isNonEmpty),
    Array.take(2),
    Array.map((word) => word.charAt(0).toUpperCase()),
    Array.join(""),
  );
