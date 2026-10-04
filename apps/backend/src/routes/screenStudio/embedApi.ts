import { HttpApiBuilder } from "@effect/platform";
import { Effect, Layer } from "effect";
import { Api } from "#api";
import { OrgMiddlewareLive } from "#middleware/index";
import { ScreenStudioShares, screenStudioRedirect } from "./shares";

export const ScreenStudioEmbedApiLive = HttpApiBuilder.group(Api, "ScreenStudioEmbed", (handlers) =>
  Effect.gen(function* () {
    const shares = yield* ScreenStudioShares;

    return handlers
      .handle(
        "getScreenStudioVideo",
        Effect.fn("screenStudio.getVideo")(function* ({ path: { shareId } }) {
          return screenStudioRedirect(yield* shares.mediaUrl(shareId, "video"));
        }),
      )
      .handle(
        "getScreenStudioPoster",
        Effect.fn("screenStudio.getPoster")(function* ({ path: { shareId } }) {
          return screenStudioRedirect(yield* shares.mediaUrl(shareId, "poster"));
        }),
      );
  }),
).pipe(Layer.provide(Layer.mergeAll(OrgMiddlewareLive, ScreenStudioShares.Default)));
