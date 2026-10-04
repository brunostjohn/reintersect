import { HttpClient } from "@effect/platform";
import { Array, Duration, Effect, Option, Predicate, pipe } from "effect";
import { sharedBackendUrl } from "./deployment";
import { ogImageDataUri } from "./ogImages";

const CONNECT_OG_IMAGE_TIMEOUT = Duration.seconds(3);

const CONNECT_AVATAR_PATH = "/connect/avatar/"; // i18n-ignore: backend route prefix

const DECODABLE_AVATAR_QUERY = new URLSearchParams({ f: "jpeg" });

interface ConnectOgImageSource {
  readonly backendUrl: string;
  readonly url: string;
}

const decodableImageUrl = ({ backendUrl, url }: ConnectOgImageSource) =>
  pipe(
    Option.liftPredicate(url, (candidate) => URL.canParse(candidate, backendUrl)),
    Option.map((valid) => new URL(valid, backendUrl)),
    Option.map(({ href, pathname, search }) =>
      pathname.startsWith(CONNECT_AVATAR_PATH) && search === ""
        ? `${href}?${DECODABLE_AVATAR_QUERY}`
        : href,
    ),
    Option.getOrElse(() => url),
  );

const fetchConnectOgImage = ({ backendUrl, url }: ConnectOgImageSource) =>
  Effect.gen(function* () {
    const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);

    const response = yield* client.get(decodableImageUrl({ backendUrl, url }));
    const bytes = new Uint8Array(yield* response.arrayBuffer);

    return Option.map(ogImageDataUri(bytes), (image) => [url, image] as const);
  }).pipe(
    Effect.timeout(CONNECT_OG_IMAGE_TIMEOUT),
    Effect.catchTags({
      RequestError: () => Effect.succeedNone,
      ResponseError: () => Effect.succeedNone,
      TimeoutException: () => Effect.succeedNone,
    }),
    Effect.tap((image) =>
      Effect.annotateCurrentSpan("shared.connect.og.image.loaded", Option.isSome(image)),
    ),
    Effect.withSpan("shared.connect.og.image"),
  );

export const loadConnectOgImages = Effect.fn("shared.connect.og.images")(function* (
  urls: ReadonlyArray<string | null>,
) {
  const backendUrl = yield* Effect.orDie(sharedBackendUrl);

  const loaded = yield* Effect.forEach(
    Array.dedupe(Array.filter(urls, Predicate.isNotNull)),
    (url) => fetchConnectOgImage({ backendUrl, url }),
    { concurrency: "unbounded" },
  );

  return new Map(Array.getSomes(loaded));
});
