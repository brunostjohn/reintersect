import { describe, expect, it } from "@effect/vitest";
import { PublicLinkSchema } from "@reintersect/effect/types/publicLink";
import { Effect, Record, Schema } from "effect";
import { PUBLIC_CHAT_STORY_FIXTURES } from "./publicChatStoryFixture";

describe("public chat link story fixtures", () => {
  it.effect.each(Record.toEntries(PUBLIC_CHAT_STORY_FIXTURES))(
    "%s survives the wire round trip",
    ([, fixture]) =>
      Effect.gen(function* () {
        const link = yield* Schema.decodeUnknown(PublicLinkSchema)(fixture);

        expect(yield* Schema.encode(PublicLinkSchema)(link)).toEqual(fixture);
      }),
  );
});
