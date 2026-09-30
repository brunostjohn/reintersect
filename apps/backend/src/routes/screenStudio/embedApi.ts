import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { Cache, Duration, Effect, Exit, Layer, Option } from "effect";
import { Api } from "#api";
import { OrgMiddlewareLive } from "#middleware/index";
import { ScreenStudioShareNotFound } from "./errors";
import { resolveScreenStudioShare } from "./resolve";

const SCREEN_STUDIO_SHARE_CACHE_CAPACITY = 1024;
const SCREEN_STUDIO_SHARE_TTL = Duration.minutes(60);
const SCREEN_STUDIO_FAILURE_TTL = Duration.minutes(1);
const SCREEN_STUDIO_REDIRECT_MAX_AGE = Duration.minutes(5);

const redirectTo = (url: string) =>
  HttpServerResponse.redirect(url, {
    status: 302,
    headers: {
      "Cache-Control": `private, max-age=${Duration.toSeconds(SCREEN_STUDIO_REDIRECT_MAX_AGE)}`,
      "Referrer-Policy": "no-referrer",
    },
  });

export const ScreenStudioEmbedApiLive = HttpApiBuilder.group(Api, "ScreenStudioEmbed", (handlers) =>
  Effect.gen(function* () {
    const shares = yield* Cache.makeWith({
      capacity: SCREEN_STUDIO_SHARE_CACHE_CAPACITY,
      lookup: resolveScreenStudioShare,
      timeToLive: (exit) =>
        Exit.isSuccess(exit) ? SCREEN_STUDIO_SHARE_TTL : SCREEN_STUDIO_FAILURE_TTL,
    });

    return handlers
      .handle(
        "getScreenStudioVideo",
        Effect.fn("screenStudio.getVideo")(function* ({ path: { shareId } }) {
          const { video } = yield* shares.get(shareId);

          return redirectTo(video);
        }),
      )
      .handle(
        "getScreenStudioPoster",
        Effect.fn("screenStudio.getPoster")(function* ({ path: { shareId } }) {
          const { image } = yield* shares.get(shareId);

          return yield* Option.match(image, {
            onNone: () => Effect.fail(new ScreenStudioShareNotFound({ shareId })),
            onSome: (url) => Effect.succeed(redirectTo(url)),
          });
        }),
      );
  }),
).pipe(Layer.provide(OrgMiddlewareLive));
