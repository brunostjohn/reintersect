import type { MentionImageResolver, MentionToolkitLogoResolver } from "./searchContext";
import {
  ActorAvatar,
  type ActorIdentitySource,
  actorIdentity,
} from "@reintersect/effect/clientUtils";
import { Option, pipe } from "effect";

export interface ActorImageOptions {
  readonly imageResolver: MentionImageResolver;
  readonly toolkitLogoResolver?: MentionToolkitLogoResolver;
}

export const actorImageUrl = (
  actor: ActorIdentitySource | null | undefined,
  { imageResolver, toolkitLogoResolver }: ActorImageOptions,
) =>
  pipe(
    Option.fromNullable(actor),
    Option.flatMap((source) => actorIdentity(source).avatar),
    Option.flatMap(
      ActorAvatar.$match({
        StorageKey: ({ key }) => Option.fromNullable(imageResolver(key)),
        Url: ({ url }) => Option.some(url),
        Toolkit: ({ slug }) =>
          pipe(
            Option.fromNullable(toolkitLogoResolver),
            Option.flatMapNullable((resolve) => resolve(slug)),
          ),
      }),
    ),
    Option.getOrUndefined,
  );
