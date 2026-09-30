import { getPublicCallRecapPermalink } from "@reintersect/effect/schema";
import { Config, Effect, Option } from "effect";
import { sharedApolloOrigin, sharedOrigin } from "./deployment";
import { runShared } from "./runtime";

const sharedRecapPage = Effect.fn("shared.recap.page")(function* (token: string) {
  const origin = yield* Effect.orDie(sharedOrigin);
  const imagesOrigin = yield* Effect.orDie(Config.option(sharedApolloOrigin));

  return {
    shareOrigin: origin,
    pageUrl: getPublicCallRecapPermalink({ origin, token }),
    imagesOrigin: Option.getOrNull(imagesOrigin),
  };
});

export const loadSharedRecapPage = (token: string) => runShared(sharedRecapPage(token));
