import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { nestOneLevel } from "#chatImport/replyChains/nesting";

const reply = (sourceMessageId: string, replyTo?: string, threadParent?: string) => ({
  sourceMessageId,
  threadParent: Option.fromNullable(threadParent),
  replyTo: Option.fromNullable(replyTo),
});

describe("nestOneLevel", () => {
  it("nests a reply under its target and flattens deeper replies under the top-level one", () => {
    const parents = nestOneLevel([
      reply("a"),
      reply("b", "a"),
      reply("c", "b"),
      reply("d", "c"),
      reply("e", "root"),
    ]);

    expect(Array.map(parents, Option.getOrNull)).toEqual([null, "a", "a", "a", null]);
  });

  it("prefers the thread parent and never nests under a later reply", () => {
    const parents = nestOneLevel([
      reply("early", "late"),
      reply("late"),
      reply("inThread", "late", "starter"),
      reply("onThread", "inThread"),
    ]);

    expect(Array.map(parents, Option.getOrNull)).toEqual([null, null, "starter", "starter"]);
  });
});
