import type { ConvertContext } from "@reintersect/chat-import";
import { describe, expect, it } from "@effect/vitest";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit, Option, Schema } from "effect";
import conversionFixtures from "#fixtures/conversion.json";
import { SlackExportMessageSchema } from "#schema";
import {
  convertMessage,
  convertReactions,
  shortcodeToUnicode,
  unicodeToShortcode,
} from "./index.ts";

const context: ConvertContext = {
  people: new Map([
    ["UMATCHED", { memberId: "member_ada", displayName: "Ada" }],
    ["UUNMATCHED", { displayName: "Grace" }],
  ]),
  channels: new Map([
    ["CMAPPED", { teamId: "team_eng", name: "Engineering", emoji: "🛠️" }],
    ["CUNMAPPED", { name: "random" }],
  ]),
  customEmoji: new Map([["partyparrot", { id: "cemoji_parrot", name: "partyparrot" }]]),
};

describe("convertMessage goldens", () => {
  it.effect.each(conversionFixtures)("$name", (fixture) =>
    Effect.gen(function* () {
      const message = yield* Schema.decodeUnknown(SlackExportMessageSchema)(fixture.message);

      const converted = yield* convertMessage(message, context);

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

describe("convertMessage empty text", () => {
  it.effect("returns no content for whitespace only text", () =>
    Effect.gen(function* () {
      const converted = yield* convertMessage({ ts: "1.0", text: "  \n " }, context);

      expect(Option.isNone(converted.content)).toBe(true);
    }),
  );
});

describe("convertMessage unsupported rich text", () => {
  const text = "Ship *today* in <#CMAPPED>";
  const section = {
    type: "rich_text_section",
    elements: [{ type: "text", text: "Ship today" }],
  };

  it.effect.each([
    ["an unsupported element", [section, { type: "rich_text_canvas", elements: [] }]],
    [
      "an unsupported inline element",
      [
        {
          type: "rich_text_section",
          elements: [{ type: "text", text: "Ship " }, { type: "workflow" }],
        },
      ],
    ],
  ])("converts the whole message from its text when it has %s", ([, elements]) =>
    Effect.gen(function* () {
      const decode = Schema.decodeUnknown(SlackExportMessageSchema);
      const withBlocks = yield* decode({
        ts: "1.0",
        text,
        blocks: [{ type: "rich_text", elements }],
      });
      const textOnly = yield* decode({ ts: "1.0", text });

      const converted = yield* convertMessage(withBlocks, context);
      const expected = yield* convertMessage(textOnly, context);

      expect(converted).toEqual(expected);
      expect(converted.plainText).toContain("Engineering");
    }),
  );
});

describe("emoji", () => {
  it("maps short names, aliases and skin tones to unicode", () => {
    expect(Option.getOrNull(shortcodeToUnicode("tada"))).toBe("🎉");
    expect(Option.getOrNull(shortcodeToUnicode("thumbsup"))).toBe("👍");
    expect(Option.getOrNull(shortcodeToUnicode("+1::skin-tone-2"))).toBe("👍🏻");
    expect(Option.getOrNull(shortcodeToUnicode("+1", 6))).toBe("👍🏿");
    expect(Option.getOrNull(shortcodeToUnicode("tada", 3))).toBe("🎉");
    expect(Option.getOrNull(shortcodeToUnicode("simple_smile"))).toBe("🙂");
    expect(Option.isNone(shortcodeToUnicode("constructor"))).toBe(true);
  });

  it("maps unicode back to Slack's canonical short name, skin tones included", () => {
    expect(Option.getOrNull(unicodeToShortcode("🎉"))).toBe("tada");
    expect(Option.getOrNull(unicodeToShortcode("👍"))).toBe("+1");
    expect(Option.getOrNull(unicodeToShortcode("👍🏻"))).toBe("+1::skin-tone-2");
    expect(Option.getOrNull(unicodeToShortcode("👍🏿"))).toBe("+1::skin-tone-6");
    expect(Option.getOrNull(unicodeToShortcode("❤️"))).toBe("heart");
    expect(Option.getOrNull(unicodeToShortcode("❤"))).toBe("heart");
    expect(Option.isNone(unicodeToShortcode("custom:emoji-1"))).toBe(true);
  });

  it("round-trips Slack aliases through unicode to one canonical name", () => {
    const canonical = (name: string) =>
      Option.getOrNull(Option.flatMap(shortcodeToUnicode(name), unicodeToShortcode));

    expect(canonical("thumbsup")).toBe("+1");
    expect(canonical("+1::skin-tone-3")).toBe("+1::skin-tone-3");
    expect(canonical("simple_smile")).toBe("slightly_smiling_face");
  });
});

describe("convertMessage custom emoji", () => {
  const richMessage = (elements: ReadonlyArray<unknown>) =>
    Schema.decodeUnknown(SlackExportMessageSchema)({
      ts: "1.0",
      text: "",
      blocks: [{ type: "rich_text", elements }],
    });

  it.effect("normalises the Slack name before looking up the imported emoji", () =>
    Effect.gen(function* () {
      const message = yield* richMessage([
        {
          type: "rich_text_section",
          elements: [
            { type: "emoji", name: "PartyParrot", skin_tone: 2 },
            { type: "emoji", name: "rei_logo" },
          ],
        },
      ]);

      const converted = yield* convertMessage(message, context);

      expect(converted.plainText).toBe(":partyparrot::rei_logo:");
      expect(Option.getOrNull(converted.content)).toEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "customEmoji", attrs: { id: "cemoji_parrot", name: "partyparrot" } },
              { type: "text", text: ":rei_logo:" },
            ],
          },
        ],
      });
    }),
  );

  it.effect("keeps a custom emoji as its short name inside preformatted text", () =>
    Effect.gen(function* () {
      const message = yield* richMessage([
        {
          type: "rich_text_preformatted",
          elements: [
            { type: "text", text: "ship " },
            { type: "emoji", name: "partyparrot" },
          ],
        },
      ]);

      const converted = yield* convertMessage(message, context);

      expect(Option.getOrNull(converted.content)).toEqual({
        type: "doc",
        content: [
          {
            type: "codeBlock",
            attrs: { language: null },
            content: [{ type: "text", text: "ship :partyparrot:" }],
          },
        ],
      });
    }),
  );

  it.effect("keeps custom short names as text without imported emoji", () =>
    Effect.gen(function* () {
      const converted = yield* convertMessage(
        { ts: "1.0", text: ":partyparrot: :tada:" },
        { people: context.people, channels: context.channels },
      );

      expect(converted.plainText).toBe(":partyparrot: 🎉");
    }),
  );
});

describe("convertReactions", () => {
  it("maps reactions with unicode, custom names and counts", () => {
    expect(
      convertReactions([
        { name: "+1::skin-tone-3", users: ["U1", "U2"], count: 2 },
        { name: "partyparrot", users: ["U1"] },
        { name: "eyes", count: 4 },
      ]),
    ).toEqual([
      { name: "+1::skin-tone-3", unicode: "👍🏼", count: 2, sourceUserIds: ["U1", "U2"] },
      { name: "partyparrot", unicode: null, count: 1, sourceUserIds: ["U1"] },
      { name: "eyes", unicode: "👀", count: 4, sourceUserIds: [] },
    ]);
  });
});

describe("convertMessage user groups", () => {
  const groupContext: ConvertContext = {
    ...context,
    people: new Map([
      ...context.people,
      ["S0ONCALL", { memberId: "actor_oncall", displayName: "acme-oncall" }],
    ]),
  };

  it.effect.each([
    {
      name: "mrkdwn",
      message: { ts: "1.0", text: "Paging <!subteam^S0ONCALL> and <!subteam^S0OTHER|@design>" },
    },
    {
      name: "rich text",
      message: {
        ts: "1.0",
        text: "Paging <!subteam^S0ONCALL> and <!subteam^S0OTHER|@design>",
        blocks: [
          {
            type: "rich_text",
            elements: [
              {
                type: "rich_text_section",
                elements: [
                  { type: "text", text: "Paging " },
                  { type: "usergroup", usergroup_id: "S0ONCALL" },
                  { type: "text", text: " and " },
                  { type: "usergroup", usergroup_id: "S0OTHER" },
                ],
              },
            ],
          },
        ],
      },
    },
  ])("mentions a known user group and keeps an unknown one as text in $name", ({ message }) =>
    Effect.gen(function* () {
      const decoded = yield* Schema.decodeUnknown(SlackExportMessageSchema)(message);

      const converted = yield* convertMessage(decoded, groupContext);
      const serialized = JSON.stringify(Option.getOrNull(converted.content));

      expect(serialized).toContain('"itemType":"person"');
      expect(serialized).toContain('"id":"actor_oncall"');
      expect(serialized).toContain("@design");
      expect(serialized).not.toContain("S0OTHER");
    }),
  );
});
