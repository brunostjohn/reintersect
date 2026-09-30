import { HttpClient } from "@effect/platform";
import {
  AVATAR_JPEG_WIDTH,
  entityVariantKey,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { apolloRecapImages, PLAIN_RECAP_IMAGES } from "@reintersect/recap-svelte/images";
import { Array, Config, Duration, Effect, Encoding, Option } from "effect";
import { sharedApolloOrigin } from "./deployment";

const OG_IMAGE_TIMEOUT = Duration.seconds(3);

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const PNG_HEADER_LENGTH = 24;

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

const JPEG_FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2]);

interface OgImageSource {
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
}

const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

const jpegFrameOffset = (data: DataView, offset: number): Option.Option<number> => {
  if (offset + 2 > data.byteLength) return Option.none();

  const next = offset + data.getUint16(offset);

  if (next + 9 > data.byteLength) return Option.none();
  if (JPEG_FRAME_MARKERS.has(data.getUint8(next + 1))) return Option.some(next);

  return jpegFrameOffset(data, next + 2);
};

export const ogImageDataUri = (bytes: Uint8Array) => {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const encoded = () => Encoding.encodeBase64(bytes);

  if (startsWith(bytes, PNG_SIGNATURE) && bytes.length >= PNG_HEADER_LENGTH) {
    return Option.some(`data:image/png;base64,${encoded()}`);
  }
  if (startsWith(bytes, JPEG_SIGNATURE) && Option.isSome(jpegFrameOffset(data, 4))) {
    return Option.some(`data:image/jpeg;base64,${encoded()}`);
  }

  return Option.none();
};

export const ogImageUrl = (origin: Option.Option<string>, source: OgImageSource) => {
  const images = Option.match(origin, {
    onNone: () => PLAIN_RECAP_IMAGES,
    onSome: apolloRecapImages,
  });
  const jpegVariant = Option.flatMap(
    Option.all([origin, Option.fromNullable(source.image)]),
    ([apollo, image]) => {
      if (source.imageTransformedAt === null) return Option.none();

      const prefix = `${apollo.replace(/\/$/u, "")}/`;

      return Option.map(
        stripKnownCdnPrefixes(image, [prefix]),
        (originalKey) =>
          `${prefix}${entityVariantKey({ originalKey, width: AVATAR_JPEG_WIDTH, format: "jpeg" })}`,
      );
    },
  );

  return Option.orElse(jpegVariant, () => Option.fromNullable(images.src(source.image)));
};

const fetchOgImage = (url: string) =>
  Effect.gen(function* () {
    const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);

    const response = yield* client.get(url);
    const bytes = new Uint8Array(yield* response.arrayBuffer);

    return ogImageDataUri(bytes);
  }).pipe(
    Effect.timeout(OG_IMAGE_TIMEOUT),
    Effect.catchTags({
      RequestError: () => Effect.succeedNone,
      ResponseError: () => Effect.succeedNone,
      TimeoutException: () => Effect.succeedNone,
    }),
    Effect.tap((image) =>
      Effect.annotateCurrentSpan("shared.og.image.loaded", Option.isSome(image)),
    ),
    Effect.withSpan("shared.og.image"),
  );

const loadOgImage = (origin: Option.Option<string>, source: OgImageSource) =>
  Effect.map(Effect.transposeMapOption(ogImageUrl(origin, source), fetchOgImage), Option.flatten);

interface OgCardPerson extends OgImageSource {
  readonly id: string;
}

interface OgCardImageSources {
  readonly people: readonly OgCardPerson[];
  readonly logo: OgImageSource;
}

export const loadOgCardImages = Effect.fn("shared.og.images")(function* ({
  people,
  logo,
}: OgCardImageSources) {
  const origin = yield* Effect.orDie(Config.option(sharedApolloOrigin));

  const [photos, logoImage] = yield* Effect.all(
    [
      Effect.forEach(
        people,
        (person) =>
          Effect.map(
            loadOgImage(origin, person),
            Option.map((photo) => [person.id, photo] as const),
          ),
        { concurrency: "unbounded" },
      ),
      loadOgImage(origin, logo),
    ],
    { concurrency: "unbounded" },
  );

  return { photos: new Map(Array.getSomes(photos)), logo: Option.getOrNull(logoImage) };
});
