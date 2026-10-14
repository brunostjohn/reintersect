import type { DiscordConvertContext } from "#types";
import { describe, expect, it } from "@effect/vitest";
import { textDocument, validateTiptapDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit, Option } from "effect";
import conversionFixtures from "#fixtures/conversion.json";
import { buildDiscordMessage } from "#testing/message";
import { convertDiscordMessage, DISCORD_SPOILER_TEXT, hasDiscordSpoiler } from "./index.ts";

const context: DiscordConvertContext = {
  people: new Map([
    ["111", { memberId: "member_ada", displayName: "Ada" }],
    ["222", { displayName: "Grace" }],
  ]),
  channels: new Map([
    ["333", { teamId: "team_eng", name: "Engineering", emoji: "🛠️" }],
    ["444", { name: "random" }],
  ]),
  customEmoji: new Map([["partyparrot", { id: "cemoji_parrot", name: "partyparrot" }]]),
  roles: new Map([["555", "Moderators"]]),
};

describe("convertDiscordMessage goldens", () => {
  it.effect.each(conversionFixtures)("$name", (fixture) =>
    Effect.gen(function* () {
      const { isBot, ...fields } = fixture.message;
      const message = buildDiscordMessage({
        ...fields,
        author: {
          id: "111",
          username: "ada",
          displayName: "Ada",
          avatarUrl: null,
          isBot: isBot ?? false,
        },
      });

      const converted = yield* convertDiscordMessage(message, context);

      expect(converted.plainText).toBe(fixture.expected.plainText);
      expect(Option.getOrNull(converted.content)).toEqual(fixture.expected.content);

      if (fixture.expected.content !== null) {
        const validation = yield* Effect.exit(
          validateTiptapDocument({ type: "comments", document: fixture.expected.content }),
        );

        expect(Exit.isSuccess(validation)).toBe(true);
      }
    }),
  );
});

describe("convertDiscordMessage fallbacks", () => {
  it.effect("renders a command response's embeds because it is an app message", () =>
    Effect.gen(function* () {
      const converted = yield* convertDiscordMessage(
        buildDiscordMessage({ type: 20, embeds: [{ title: "Weather", description: null }] }),
        context,
      );

      expect(converted.plainText).toBe("Weather");
    }),
  );

  it.effect("falls back to a plain text document when the rich document is invalid", () =>
    Effect.gen(function* () {
      const converted = yield* convertDiscordMessage(
        buildDiscordMessage({ content: "**yay** <:broken:1>" }),
        { ...context, customEmoji: new Map([["broken", { id: "", name: "broken" }]]) },
      );

      expect(converted.plainText).toBe("yay");
      expect(Option.getOrNull(converted.content)).toEqual(textDocument(["yay"]));
    }),
  );
});

describe("Discord spoilers", () => {
  it.effect("hides everything inside a spoiler, mentions and links included", () =>
    Effect.gen(function* () {
      const converted = yield* convertDiscordMessage(
        buildDiscordMessage({ content: "it was ||<@111> at https://secret.example||" }),
        context,
      );

      expect(converted.plainText).toBe(`it was ${DISCORD_SPOILER_TEXT}`);
      expect(Option.getOrNull(converted.content)).toEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "it was " },
              { type: "text", text: DISCORD_SPOILER_TEXT },
            ],
          },
        ],
      });
    }),
  );

  it("finds a spoiler wherever a person can hide text", () => {
    expect(hasDiscordSpoiler("the answer is ||42||")).toBe(true);
    expect(hasDiscordSpoiler("> quoted ||secret||")).toBe(true);
    expect(hasDiscordSpoiler("- an item with **bold ||nested||** text")).toBe(true);
  });

  it("does not take code or a lone pair of bars for a spoiler", () => {
    expect(hasDiscordSpoiler("plain text")).toBe(false);
    expect(hasDiscordSpoiler("`||not hidden||`")).toBe(false);
    expect(hasDiscordSpoiler("```\n||not hidden||\n```")).toBe(false);
    expect(hasDiscordSpoiler("half open ||")).toBe(false);
  });
});
