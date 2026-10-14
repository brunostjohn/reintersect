import { describe, expect, it } from "@effect/vitest";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Effect, Option } from "effect";
import { PROMOTED_TITLE_MAX_LENGTH } from "#chatImport/constants";
import { messageDocument, provisionalChatTitle } from "#connect/chat/content";
import { fileLine, noticeLine } from "#connect/chat/standInInbound";

const CREATED_AT = new Date("2026-10-04T12:00:00.000Z");

const provisional = (plainText: string) =>
  provisionalChatTitle({ provider: "discord", plainText, createdAt: CREATED_AT });

describe("provisionalChatTitle", () => {
  it.effect("takes only the first line of a multi-line message", () =>
    Effect.gen(function* () {
      expect(yield* provisional("Release checklist\n- tag the build\n- push the tag")).toBe(
        "Release checklist",
      );
    }),
  );

  it.effect("cuts a long first sentence at a word within the title length", () =>
    Effect.gen(function* () {
      const title = yield* provisional(`${"migration ".repeat(20)}is stuck`);

      expect(title.length).toBeLessThanOrEqual(PROMOTED_TITLE_MAX_LENGTH);
      expect(title).not.toContain("\n");
      expect(title.endsWith("…")).toBe(true);
    }),
  );
});

describe("messageDocument", () => {
  const href = "https://acme.slack.com/archives/C123/p1790000000000100";
  const line = fileLine("plan.pdf couldn't be copied. Open it in Slack.", Option.some(href));
  const standIn = noticeLine({
    sentence: "A Slack message Reintersect can't show.",
    action: "Open it in Slack.",
    href: Option.some(href),
  });
  const text = (value: string) => paragraphNode([textNode(value)]);

  it.effect("writes what was staged after the body", () =>
    Effect.gen(function* () {
      const body = [text("Shipping on Thursday.")];
      const document = yield* messageDocument({
        type: "comments",
        converted: { body, plainText: "Shipping on Thursday.", hash: "hash" },
        attachments: [line],
        standIn,
      });

      expect(document).toEqual(documentNode([...body, line]));
    }),
  );

  it.effect("stands in for a message with no words and nothing staged", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "comments",
        converted: { body: [], plainText: "", hash: "hash" },
        attachments: [],
        standIn,
      });

      expect(document).toEqual(documentNode([standIn]));
    }),
  );

  it.effect("stands in for a body that holds only blank paragraphs", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "posts",
        converted: { body: [paragraphNode(), text("   ")], plainText: "   ", hash: "hash" },
        attachments: [],
        standIn,
      });

      expect(document).toEqual(documentNode([standIn]));
    }),
  );

  it.effect("does not stand in while a file line carries the message", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "comments",
        converted: { body: [], plainText: "", hash: "hash" },
        attachments: [line],
        standIn,
      });

      expect(document).toEqual(documentNode([line]));
    }),
  );

  it.effect("falls back to the plain text when the body cannot be stored", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "comments",
        converted: {
          body: [{ type: "unknownBlock" }],
          plainText: "Shipping on Thursday.",
          hash: "hash",
        },
        attachments: [line],
        standIn,
      });

      expect(document).toEqual(documentNode([text("Shipping on Thursday."), line]));
    }),
  );

  it.effect("keeps a line even when nothing else about the message can be stored", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "comments",
        converted: { body: [{ type: "unknownBlock" }], plainText: "", hash: "hash" },
        attachments: [{ type: "unknownUpload" }, line],
        standIn,
      });

      expect(document).toEqual(documentNode([line]));
    }),
  );

  it.effect("stands in when the body cannot be stored and there is no text or file", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "comments",
        converted: { body: [{ type: "unknownBlock" }], plainText: "", hash: "hash" },
        attachments: [],
        standIn,
      });

      expect(document).toEqual(documentNode([standIn]));
    }),
  );

  it.effect("stands in when the only thing staged cannot be stored either", () =>
    Effect.gen(function* () {
      const document = yield* messageDocument({
        type: "comments",
        converted: { body: [{ type: "unknownBlock" }], plainText: "", hash: "hash" },
        attachments: [{ type: "unknownUpload" }],
        standIn,
      });

      expect(document).toEqual(documentNode([standIn]));
    }),
  );
});
