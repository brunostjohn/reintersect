import { Effect, Option } from "effect";
import { ActorAvatar } from "#utils/actorIdentity";
import { backendUrl } from "#utils/appUrl";
import { S3Service } from "./service";

interface ResolveActorAvatarUrlOptions {
  readonly avatar: Option.Option<ActorAvatar>;
  readonly cdn: "apollo" | "aphrodite";
}

export const resolveActorAvatarUrl = Effect.fn("resolveActorAvatarUrl")(function* ({
  avatar,
  cdn,
}: ResolveActorAvatarUrlOptions) {
  const { getFile } = yield* S3Service;

  return yield* Option.match(avatar, {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: ActorAvatar.$match({
      StorageKey: ({ key }) => getFile({ key, cdn }).pipe(Effect.map(Option.some)),
      Url: ({ url }) => Effect.succeed(Option.some(url)),
      Toolkit: ({ slug }) =>
        Effect.succeed(Option.some(`${backendUrl}/toolkit-logo/${encodeURIComponent(slug)}?v=2`)),
    }),
  });
});
