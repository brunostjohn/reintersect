import { Array, Match, Predicate, Record } from "effect";

export const SYSTEM_METADATA_SENTINEL = "\u001E";
export const SYSTEM_METADATA_TAG = `reintersect_system_metadata${SYSTEM_METADATA_SENTINEL}`;
export const SYSTEM_METADATA_OPEN_TAG = `<${SYSTEM_METADATA_TAG}>`;
export const SYSTEM_METADATA_CLOSE_TAG = `</${SYSTEM_METADATA_TAG}>`;
export const SYSTEM_MESSAGE_TAG = `system-message${SYSTEM_METADATA_SENTINEL}`;
export const SYSTEM_METADATA_SENTINEL_REJECTION = "Content contains a reserved system character";

const SYSTEM_METADATA_BLOCK = new RegExp(
  `${SYSTEM_METADATA_OPEN_TAG}\\n[\\s\\S]*?\\n${SYSTEM_METADATA_CLOSE_TAG}\\n\\n`,
  "g",
);

export const stripSystemMetadata = (text: string) => text.replaceAll(SYSTEM_METADATA_BLOCK, "");

export const SYSTEM_METADATA_SENTINEL_REPLACEMENT = "\\u001E";

export const neutralizeSystemMetadataSentinel = (text: string) =>
  text.replaceAll(SYSTEM_METADATA_SENTINEL, SYSTEM_METADATA_SENTINEL_REPLACEMENT);

export const containsSystemMetadataSentinel = (value: unknown): boolean =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (text) => text.includes(SYSTEM_METADATA_SENTINEL)),
    Match.when(Array.isArray, (items) => Array.some(items, containsSystemMetadataSentinel)),
    Match.when(Predicate.isRecord, (record) =>
      Array.some(Record.values(record), containsSystemMetadataSentinel),
    ),
    Match.orElse(() => false),
  );
