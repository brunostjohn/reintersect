import type { SceneAvatarResolver } from "@reintersect/passport-svelte";
import { Option, pipe } from "effect";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { wrapApollo } from "$lib/utils";

export const resolvePassportAvatar: SceneAvatarResolver = (avatar) =>
  pipe(
    Option.fromNullable(wrapApollo(avatar?.image)),
    Option.map((url) => ({
      url,
      srcset: buildAvatarSrcset({ image: url, imageTransformedAt: avatar?.imageTransformedAt }),
    })),
    Option.getOrNull,
  );
