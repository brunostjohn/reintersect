import { HttpServerResponse } from "@effect/platform";
import { Cache, Duration, Effect, Exit, Match, Option } from "effect";
import { ScreenStudioShareNotFound } from "./errors";
import { resolveScreenStudioShare } from "./resolve";

const SCREEN_STUDIO_SHARE_CACHE_CAPACITY = 1024;

const SCREEN_STUDIO_SHARE_TTL = Duration.minutes(60);

const SCREEN_STUDIO_FAILURE_TTL = Duration.minutes(1);

const SCREEN_STUDIO_REDIRECT_MAX_AGE = Duration.minutes(5);

export type ScreenStudioMedia = "video" | "poster";

export class ScreenStudioShares extends Effect.Service<ScreenStudioShares>()(
  "@reintersect/backend/ScreenStudioShares",
  {
    effect: Effect.gen(function* () {
      const shares = yield* Cache.makeWith({
        capacity: SCREEN_STUDIO_SHARE_CACHE_CAPACITY,
        lookup: resolveScreenStudioShare,
        timeToLive: (exit) =>
          Exit.isSuccess(exit) ? SCREEN_STUDIO_SHARE_TTL : SCREEN_STUDIO_FAILURE_TTL,
      });

      const mediaUrl = (shareId: string, media: ScreenStudioMedia) =>
        Effect.flatMap(shares.get(shareId), ({ video, image }) =>
          Match.value(media).pipe(
            Match.when("video", () => Effect.succeed(video)),
            Match.when("poster", () =>
              Option.match(image, {
                onNone: () => Effect.fail(new ScreenStudioShareNotFound({ shareId })),
                onSome: Effect.succeed,
              }),
            ),
            Match.exhaustive,
          ),
        );

      return { mediaUrl };
    }),
  },
) {}

export const screenStudioRedirect = (url: string) =>
  HttpServerResponse.redirect(url, {
    status: 302,
    headers: {
      "Cache-Control": `private, max-age=${Duration.toSeconds(SCREEN_STUDIO_REDIRECT_MAX_AGE)}`,
      "Referrer-Policy": "no-referrer",
    },
  });
