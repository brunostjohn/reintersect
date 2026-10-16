import type { BlockUiPath } from "./types.ts";
import { Array, Either, Option, Schema } from "effect";
import { BLOCK_UI_LIMITS, limitIssue } from "./limits.ts";

const RawChildrenSchema = Schema.Struct({ content: Schema.Array(Schema.Unknown) });

const rawChildren = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(RawChildrenSchema)(value), {
    onNone: () => [],
    onSome: ({ content }) => content,
  });

const firstTooDeep = (
  value: unknown,
  path: BlockUiPath,
  depth: number,
): Option.Option<BlockUiPath> =>
  depth > BLOCK_UI_LIMITS.depth * 2
    ? Option.some(path)
    : Array.findFirst(rawChildren(value), (child, index) =>
        firstTooDeep(child, [...path, "content", index], depth + 1),
      );

const serializedBytes = (value: unknown) =>
  Either.try(() => new TextEncoder().encode(JSON.stringify(value)).length);

const sizeIssues = (json: unknown) =>
  Either.match(serializedBytes(json), {
    onLeft: () => [
      {
        reason: "malformed" as const,
        rule: "BlockUiLimit" as const,
        path: [],
        message: "Block is not JSON",
      },
    ],
    onRight: (bytes) =>
      bytes > BLOCK_UI_LIMITS.serializedBytes
        ? [limitIssue([], `Blocks can be at most ${BLOCK_UI_LIMITS.serializedBytes} bytes`)]
        : [],
  });

export const blockUiRawLimitIssues = (json: unknown) =>
  Option.match(firstTooDeep(json, [], 0), {
    onNone: () => sizeIssues(json),
    onSome: (path) => [limitIssue(path, `Blocks can nest at most ${BLOCK_UI_LIMITS.depth} levels`)],
  });
