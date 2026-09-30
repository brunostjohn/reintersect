import { Effect } from "effect";
import { REINTERSECT_EMOJI_IMAGE_PATH } from "#schema/integrations";
import { rootSubdomainFor } from "#utils/rootSubdomain";

const PRODUCTION_STAGE = "production";

export const reintersectEmojiImageUrl = Effect.sync(
  () => `${rootSubdomainFor("dashboard", PRODUCTION_STAGE)}${REINTERSECT_EMOJI_IMAGE_PATH}`,
);

export const reintersectEmojiImageTag = reintersectEmojiImageUrl.pipe(
  Effect.map((url) => `<img src="${url}" height="16" alt="" align="absmiddle">`),
);
