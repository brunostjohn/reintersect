import { HttpApiSchema, Multipart } from "@effect/platform";
import { Array, Option, Schema } from "effect";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import { ReintersectAppAssetIdSchema } from "./primitives";

export const REINTERSECT_APP_ICON_MAX_BYTES = 1024 * 1024;

export const REINTERSECT_APP_ICON_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
] as const;

export type ReintersectAppIconContentType = (typeof REINTERSECT_APP_ICON_CONTENT_TYPES)[number];

type IconSignature = readonly [ReintersectAppIconContentType, (bytes: Uint8Array) => boolean];

const asciiBytes = (text: string) => Array.map(text.split(""), (letter) => letter.charCodeAt(0));

const matchesAt = (bytes: Uint8Array, signature: ReadonlyArray<number>, offset: number) =>
  bytes.length >= offset + signature.length &&
  Array.every(signature, (byte, index) => bytes[offset + index] === byte);

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

const GIF_SIGNATURES = [asciiBytes("GIF87a"), asciiBytes("GIF89a")];

const AVIF_BRANDS = ["avif", "avis"];

const brandAt = (bytes: Uint8Array, offset: number) =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4));

const isAvif = (bytes: Uint8Array) => {
  if (bytes.length < 16 || !matchesAt(bytes, asciiBytes("ftyp"), 4)) return false;

  const declared = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  const boxSize = declared === 0 ? bytes.length : Math.min(bytes.length, declared);
  const brandOffsets = Array.filter(
    [8, ...Array.makeBy(Math.ceil(boxSize / 4), (index) => 16 + index * 4)],
    (offset) => offset + 4 <= boxSize,
  );

  return Array.some(brandOffsets, (offset) => Array.contains(AVIF_BRANDS, brandAt(bytes, offset)));
};

const ICON_SIGNATURES: ReadonlyArray<IconSignature> = [
  ["image/png", (bytes) => matchesAt(bytes, PNG_SIGNATURE, 0)],
  ["image/jpeg", (bytes) => matchesAt(bytes, JPEG_SIGNATURE, 0)],
  ["image/gif", (bytes) => Array.some(GIF_SIGNATURES, (gif) => matchesAt(bytes, gif, 0))],
  [
    "image/webp",
    (bytes) => matchesAt(bytes, asciiBytes("RIFF"), 0) && matchesAt(bytes, asciiBytes("WEBP"), 8),
  ],
  ["image/avif", isAvif],
];

export const reintersectAppIconContentTypeOf = (bytes: Uint8Array) =>
  Option.map(
    Array.findFirst(ICON_SIGNATURES, ([, matches]) => matches(bytes)),
    ([contentType]) => contentType,
  );

export const ReintersectAppUploadIconPayloadSchema = HttpApiSchema.Multipart(
  Schema.Struct({ icon: Multipart.SingleFileSchema }),
  { maxFileSize: Option.some(REINTERSECT_APP_ICON_MAX_BYTES) },
).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppIconSchema = Schema.Struct({ assetId: ReintersectAppAssetIdSchema });
