import type { CollabPresence } from "#collab/host/hocuspocus";
import { PrismaService } from "@reintersect/database";
import { cdnPrefixesForStage, stripKnownCdnPrefixes } from "@reintersect/effect/imageVariants";
import { userDisplayName } from "@reintersect/effect/utils/userDisplayName";
import { Array, Config, Effect, Option } from "effect";

interface StoredAvatarOptions {
  readonly image: Option.Option<string>;
  readonly prefixes: ReadonlyArray<string>;
}

const storedAvatarUrl = ({ image, prefixes }: StoredAvatarOptions) =>
  Option.flatMap(image, (stored) =>
    Option.flatMap(stripKnownCdnPrefixes(stored, prefixes), (key) =>
      key === stored
        ? Option.map(Array.last(prefixes), (prefix) => `${prefix}${key}`)
        : Option.some(stored),
    ),
  );

export const loadCollabPresence = Effect.fn("collab.presence.load")(function* (userId: string) {
  const db = yield* PrismaService;

  const stage = yield* Config.string("APP_STAGE").pipe(
    Config.withDefault("development"),
    Effect.orDie,
  );
  const user = yield* db.user.findUnique({
    where: { id: userId },
    select: { name: true, firstName: true, lastName: true, image: true },
  });
  const image = Option.flatMap(Option.fromNullable(user), (found) =>
    Option.fromNullable(found.image),
  );

  return {
    name: userDisplayName(user),
    avatarUrl: Option.getOrNull(storedAvatarUrl({ image, prefixes: cdnPrefixesForStage(stage) })),
  } satisfies CollabPresence;
});
