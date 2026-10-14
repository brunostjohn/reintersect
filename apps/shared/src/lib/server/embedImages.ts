import type { PublicLinkPageState } from "$lib/publicLinks/types";
import { HttpClient } from "@effect/platform";
import { Array, Duration, Effect, Option, Predicate } from "effect";
import { publicLinkEmbedPeople } from "$lib/publicLinks/summary";
import { sharedBackendUrl } from "./deployment";

const EMBED_IMAGE_TIMEOUT = Duration.seconds(2);

const IMAGE_CONTENT_TYPE = "image/";

interface EmbedImageSource {
  readonly backendUrl: string;
  readonly url: string;
}

const loadsAsImage = ({ backendUrl, url }: EmbedImageSource) =>
  Effect.gen(function* () {
    if (!URL.canParse(url, backendUrl)) return Option.none<string>();

    const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);

    const response = yield* client.get(new URL(url, backendUrl).href);
    yield* response.arrayBuffer;

    return Option.liftPredicate(url, () =>
      (response.headers["content-type"] ?? "").startsWith(IMAGE_CONTENT_TYPE),
    );
  }).pipe(
    Effect.timeout(EMBED_IMAGE_TIMEOUT),
    Effect.catchTags({
      RequestError: () => Effect.succeedNone,
      ResponseError: () => Effect.succeedNone,
      TimeoutException: () => Effect.succeedNone,
    }),
    Effect.tap((image) =>
      Effect.annotateCurrentSpan("shared.publicLink.embed.image.loaded", Option.isSome(image)),
    ),
    Effect.withSpan("shared.publicLink.embed.image"),
  );

const embedImageUrls = (state: PublicLinkPageState) =>
  state._tag === "Ready"
    ? Array.dedupe(
        Array.filter(
          [
            state.link.workspace.logoUrl,
            ...Array.map(publicLinkEmbedPeople(state.link), ({ avatarUrl }) => avatarUrl),
          ],
          Predicate.isNotNull,
        ),
      )
    : [];

export const loadEmbedImages = Effect.fn("shared.publicLink.embed.images")(function* (
  state: PublicLinkPageState,
) {
  const backendUrl = yield* Effect.orDie(sharedBackendUrl);

  const loaded = yield* Effect.forEach(
    embedImageUrls(state),
    (url) => loadsAsImage({ backendUrl, url }),
    { concurrency: "unbounded" },
  );

  return Array.getSomes(loaded);
});
