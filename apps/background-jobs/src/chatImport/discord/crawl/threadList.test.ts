import type { DiscordThread } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  hasMessagesPhase,
  hasThreadPhase,
  planThreadBatch,
  threadsAfter,
} from "#chatImport/discord/crawl/threadList";

const thread = (id: string, messageCount: number): DiscordThread => ({
  id,
  type: 11,
  parentId: Option.some("1200000000000000001"),
  name: Option.some(`thread ${id}`),
  ownerId: Option.none(),
  lastMessageId: Option.none(),
  messageCount: Option.some(messageCount),
  totalMessageSent: Option.none(),
  memberCount: Option.none(),
  appliedTags: [],
  flags: 0,
  threadMetadata: Option.none(),
});

const ids = (threads: ReadonlyArray<DiscordThread>) => Array.map(threads, ({ id }) => id);

describe("planThreadBatch", () => {
  it("takes threads until their messages exceed the budget", () => {
    const [batch, rest] = planThreadBatch([thread("1", 40), thread("2", 40), thread("3", 40)], 100);

    expect(ids(batch)).toEqual(["1", "2"]);
    expect(ids(rest)).toEqual(["3"]);
  });

  it("always takes one thread even when it alone exceeds the budget", () => {
    const [batch, rest] = planThreadBatch([thread("1", 500), thread("2", 1)], 100);

    expect(ids(batch)).toEqual(["1"]);
    expect(ids(rest)).toEqual(["2"]);
  });

  it("takes everything that fits", () => {
    const [batch, rest] = planThreadBatch([thread("1", 1), thread("2", 1)], 100);

    expect(ids(batch)).toEqual(["1", "2"]);
    expect(rest).toEqual([]);
  });
});

describe("threadsAfter", () => {
  it("drops threads up to the cursor in snowflake order", () => {
    const threads = [thread("9", 1), thread("10", 1), thread("11", 1)];

    expect(ids(threadsAfter(threads, Option.some("9")))).toEqual(["10", "11"]);
    expect(ids(threadsAfter(threads, Option.none()))).toEqual(["9", "10", "11"]);
  });
});

describe("channel phases", () => {
  it("crawls messages and threads by channel kind", () => {
    expect(
      Array.map(
        ["text", "announcement", "forum", "media", "voice", "stage", "privateThread"] as const,
        (kind) => [kind, hasMessagesPhase(kind), hasThreadPhase(kind)],
      ),
    ).toEqual([
      ["text", true, true],
      ["announcement", true, true],
      ["forum", false, true],
      ["media", false, true],
      ["voice", true, false],
      ["stage", true, false],
      ["privateThread", false, true],
    ]);
  });
});
