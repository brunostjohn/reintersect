import { Match, Option } from "effect";

export interface ImageDimensions {
  readonly width: number;
  readonly height: number;
}

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

const sized = (bytes: Uint8Array, minimum: number, read: (view: DataView) => ImageDimensions) =>
  bytes.length >= minimum ? Option.some(read(viewOf(bytes))) : Option.none();

const pngSize = (bytes: Uint8Array) =>
  sized(bytes, 24, (view) => ({ width: view.getUint32(16), height: view.getUint32(20) }));

const gifSize = (bytes: Uint8Array) =>
  sized(bytes, 10, (view) => ({
    width: view.getUint16(6, true),
    height: view.getUint16(8, true),
  }));

const FOURTEEN_BITS = 2 ** 14;

const low14 = (value: number) => value % FOURTEEN_BITS;

const uint24 = (view: DataView, offset: number) =>
  view.getUint8(offset) + view.getUint8(offset + 1) * 2 ** 8 + view.getUint8(offset + 2) * 2 ** 16;

const webpSize = (bytes: Uint8Array) =>
  Match.value(ascii(bytes, 12, 4)).pipe(
    Match.when("VP8 ", () =>
      sized(bytes, 30, (view) => ({
        width: low14(view.getUint16(26, true)),
        height: low14(view.getUint16(28, true)),
      })),
    ),
    Match.when("VP8L", () =>
      sized(bytes, 25, (view) => {
        const bits = view.getUint32(21, true);

        return {
          width: low14(bits) + 1,
          height: low14(Math.floor(bits / FOURTEEN_BITS)) + 1,
        };
      }),
    ),
    Match.when("VP8X", () =>
      sized(bytes, 30, (view) => ({ width: uint24(view, 24) + 1, height: uint24(view, 27) + 1 })),
    ),
    Match.orElse(() => Option.none<ImageDimensions>()),
  );

const jpegSizeFrom = (view: DataView, offset: number): Option.Option<ImageDimensions> => {
  if (offset + 9 > view.byteLength || view.getUint8(offset) !== 0xff) return Option.none();

  const marker = view.getUint8(offset + 1);

  return JPEG_SOF_MARKERS.has(marker)
    ? Option.some({ width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) })
    : jpegSizeFrom(view, offset + 2 + view.getUint16(offset + 2));
};

const jpegSize = (bytes: Uint8Array) =>
  bytes.length > 4 ? jpegSizeFrom(viewOf(bytes), 2) : Option.none();

export const imageDimensions = (bytes: Uint8Array, mediaType: string) =>
  Match.value(mediaType).pipe(
    Match.when("image/png", () => pngSize(bytes)),
    Match.when("image/gif", () => gifSize(bytes)),
    Match.when("image/webp", () =>
      ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP"
        ? webpSize(bytes)
        : Option.none<ImageDimensions>(),
    ),
    Match.when("image/jpeg", () => jpegSize(bytes)),
    Match.orElse(() => Option.none<ImageDimensions>()),
  );
