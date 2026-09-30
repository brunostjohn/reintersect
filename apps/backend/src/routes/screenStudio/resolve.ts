import { LinkFetcher, parseHtmlMeta } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { ScreenStudioShareNotFound, ScreenStudioShareUnavailable } from "./errors";

const SCREEN_STUDIO_SHARE_ORIGIN = "https://screen.studio";
const SCREEN_STUDIO_MEDIA_HOST_PATTERN =
  /^screen-studio-shareable-links\.[a-f0-9]+\.r2\.cloudflarestorage\.com$/u;
const MISSING_SHARE_STATUSES: ReadonlyArray<number> = [404, 410];

const allowlistedMedia = (shareId: string, candidate: string | null | undefined) =>
  Option.fromNullable(candidate).pipe(
    Option.flatMap((value) => Option.fromNullable(URL.parse(value))),
    Option.filter(
      (url) =>
        url.protocol === "https:" &&
        url.username === "" &&
        url.password === "" &&
        url.port === "" &&
        SCREEN_STUDIO_MEDIA_HOST_PATTERN.test(url.hostname) &&
        url.pathname.startsWith(`/${shareId}-`),
    ),
    Option.map((url) => url.href),
  );

export const resolveScreenStudioShare = Effect.fn("screenStudio.resolve")(function* (
  shareId: string,
) {
  const fetcher = yield* LinkFetcher;

  yield* Effect.annotateCurrentSpan({ shareId });

  const notFound = () => Effect.fail(new ScreenStudioShareNotFound({ shareId }));
  const unavailable = () => Effect.fail(new ScreenStudioShareUnavailable({ shareId }));

  const page = yield* fetcher.fetchPage(`${SCREEN_STUDIO_SHARE_ORIGIN}/share/${shareId}`).pipe(
    Effect.catchTags({
      LinkBlockedError: unavailable,
      LinkInvalidUrlError: Effect.die,
      LinkTimeoutError: unavailable,
      LinkTooLargeError: unavailable,
      LinkUnreachableError: unavailable,
      LinkUpstreamStatusError: ({ status }) =>
        MISSING_SHARE_STATUSES.includes(status) ? notFound() : unavailable(),
    }),
  );
  const meta = parseHtmlMeta(page.html ?? "", page.finalUrl);

  return yield* Option.match(allowlistedMedia(shareId, meta.video), {
    onNone: notFound,
    onSome: (video) => Effect.succeed({ video, image: allowlistedMedia(shareId, meta.imageUrl) }),
  });
});
