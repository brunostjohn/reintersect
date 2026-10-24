import { Array, Option, pipe } from "effect";

const IMAGE_TAG_ASSET_ID = /<Image\s[^>]*?\bassetId="([^"]+)"/g;

export const imageTagAssetIds = (text: string) =>
  pipe(
    Array.fromIterable(text.matchAll(IMAGE_TAG_ASSET_ID)),
    Array.filterMap((match) => Option.fromNullable(match[1])),
  );
