import type { HarnessStreamPart } from "./harnessStream";
import { Array, Match, Option, Predicate, Record, Stream } from "effect";

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;

const DATA_URL = /^\s*data:([\w.+-]+\/[\w.+-]+)(?:;[^;,]+)*;base64,([A-Za-z0-9+/]+={0,2})\s*$/u;

const MEDIA_TYPE = /^[\w.+-]+\/[\w.+-]+$/u;

const MEDIA_TYPE_KEYS = ["mediaType", "media_type", "mimeType", "type"];

const BASE64_KEY = "base64";

const TYPED_PAYLOAD_KEYS = ["data", "blob", "image_data"];

const IMAGE_OUTPUT_KEY = "stdout";

const KIND_MEDIA_TYPES: Record.ReadonlyRecord<string, string> = { pdf: "application/pdf" };

const UNKNOWN_MEDIA_TYPE = "application/octet-stream";

const isMediaType = (value: unknown): value is string =>
  Predicate.isString(value) && MEDIA_TYPE.test(value);

const isBase64 = (value: unknown): value is string =>
  Predicate.isString(value) && BASE64.test(value);

const omittedMedia = (mediaType: string, base64: string) => ({
  omitted: true,
  mediaType,
  bytes: Math.floor((base64.replace(/=+$/u, "").length * 3) / 4),
});

const ownMediaType = (record: Record.ReadonlyRecord<string, unknown>) =>
  Array.findFirst(MEDIA_TYPE_KEYS, (key) => Option.liftPredicate(record[key], isMediaType));

const omittedDataUrl = (value: string) =>
  Option.map(Option.fromNullable(DATA_URL.exec(value)), ([, mediaType, base64]) =>
    omittedMedia(mediaType, base64),
  );

const omitInlineMedia = (value: unknown, kind: Option.Option<string>): unknown => {
  if (Predicate.isString(value)) return Option.getOrElse(omittedDataUrl(value), () => value);
  if (Array.isArray(value)) return Array.map(value, (entry) => omitInlineMedia(entry, kind));
  if (!Predicate.isRecord(value) || Predicate.isError(value)) return value;

  const own = ownMediaType(value);
  const mediaType = Option.orElse(own, () =>
    Option.flatMap(kind, (name) => Record.get(KIND_MEDIA_TYPES, name)),
  );
  const payloadKeys = Array.flatten([
    [BASE64_KEY],
    Option.isSome(own) ? TYPED_PAYLOAD_KEYS : [],
    value.isImage === true ? [IMAGE_OUTPUT_KEY] : [],
  ]);
  const childKind = Option.liftPredicate(value.type, Predicate.isString);

  return Record.map(value, (entry, key) =>
    Array.contains(payloadKeys, key) && isBase64(entry)
      ? omittedMedia(
          Option.getOrElse(mediaType, () => UNKNOWN_MEDIA_TYPE),
          entry,
        )
      : omitInlineMedia(entry, childKind),
  );
};

const omitPartMedia = (part: HarnessStreamPart): HarnessStreamPart =>
  Match.value(part).pipe(
    Match.when({ type: "tool-result" }, (result) => ({
      ...result,
      output: omitInlineMedia(result.output, Option.none()),
    })),
    Match.when({ type: "raw" }, (raw) => ({
      ...raw,
      rawValue: omitInlineMedia(raw.rawValue, Option.none()),
    })),
    Match.orElse(() => part),
  );

export const omitHarnessInlineMedia = <E, R>(stream: Stream.Stream<HarnessStreamPart, E, R>) =>
  Stream.map(stream, omitPartMedia);
