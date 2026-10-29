import type { StoryGate } from "@reintersect/effect/schema";
import { createHmac } from "node:crypto";
import { Array, Option, Order, ParseResult, pipe, Schema } from "effect";

const STORY_SIGNATURE_HASH_LENGTH = 22;

const STORY_ROOM_PATTERN = /^story\/([A-Za-z0-9_-]+)\/v\/([A-Za-z0-9_-]+)@([1-9][0-9]*)$/;

const StoryRoomSegmentSchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]+$/));

const StoryRoomPartsSchema = Schema.Struct({
  storyId: StoryRoomSegmentSchema,
  sigHash: StoryRoomSegmentSchema,
  epoch: Schema.Int.pipe(Schema.positive()),
});

export type StoryRoom = typeof StoryRoomPartsSchema.Type;

export const encodeStoryRoom = ({ storyId, sigHash, epoch }: StoryRoom) =>
  `story/${storyId}/v/${sigHash}@${epoch}`;

export const StoryRoomSchema = Schema.transformOrFail(Schema.String, StoryRoomPartsSchema, {
  strict: true,
  decode: (name, _, ast) =>
    pipe(
      Option.fromNullable(STORY_ROOM_PATTERN.exec(name)),
      Option.match({
        onNone: () =>
          ParseResult.fail(
            new ParseResult.Type(ast, name, "Expected story/<storyId>/v/<sigHash>@<epoch>"),
          ),
        onSome: ([, storyId, sigHash, epoch]) =>
          ParseResult.succeed({ storyId, sigHash, epoch: Number(epoch) }),
      }),
    ),
  encode: (room) => ParseResult.succeed(encodeStoryRoom(room)),
});

export interface SignatureHashOptions {
  readonly salt: string;
  readonly gates: ReadonlyArray<StoryGate>;
}

export const signatureHash = ({ salt, gates }: SignatureHashOptions) =>
  createHmac("sha256", salt)
    .update(pipe(gates, Array.dedupe, Array.sort(Order.string), Array.join("\n")))
    .digest("base64url")
    .slice(0, STORY_SIGNATURE_HASH_LENGTH);
