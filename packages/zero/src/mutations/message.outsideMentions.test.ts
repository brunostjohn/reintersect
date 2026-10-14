import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { messageClientMutators } from "#mutations/index";
import { outsidePairMentionIds } from "#mutations/message.mentions";

const PAIR = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID];

const austin = personMentionNode(AUSTIN_MEMBER_ID, "Austin Powers");

const fabia = personMentionNode(FABIA_MEMBER_ID, "Fabia");

const stranger = personMentionNode("member-from-nowhere", "Nobody");

const quoteOf = (...content: JSONContent[]): JSONContent => ({
  type: "quote",
  attrs: {},
  content: [paragraphNode(content)],
});

const NAMING_AUSTIN = documentNode([
  paragraphNode([fabia, textNode(" ask "), austin, textNode(" and "), stranger]),
  paragraphNode([textNode("Again: "), austin]),
]);

const STORED_NAMING_AUSTIN = documentNode([
  paragraphNode([
    fabia,
    textNode(" ask "),
    textNode("@Austin Powers"),
    textNode(" and "),
    textNode("@Nobody"),
  ]),
  paragraphNode([textNode("Again: "), textNode("@Austin Powers")]),
]);

const PLAIN = documentNode([paragraphNode([textNode("I'll ask around")])]);

const sendToFabia = Effect.fn("test.sendToFabia")(function* (content: JSONContent) {
  const id = createId();

  yield* runMutator(messageClientMutators.create, {
    args: {
      id,
      content,
      toMemberId: FABIA_MEMBER_ID,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const storedMessage = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.findUniqueOrThrow({
      where: { id },
      select: { content: true, mentionedOutsideMemberIds: true },
    }),
  );

describe("outsidePairMentionIds", () => {
  it("lists each person outside the pair once, in the order they are named", () => {
    expect(outsidePairMentionIds(NAMING_AUSTIN, PAIR)).toStrictEqual([
      AUSTIN_MEMBER_ID,
      "member-from-nowhere",
    ]);
  });

  it("ignores the pair, mentions that aren't people and anything inside a quote", () => {
    const content = documentNode([
      paragraphNode([
        fabia,
        personMentionNode(BRUNO_MEMBER_ID, "Bruno"),
        { type: "mention", attrs: { id: "post-1", itemType: "post", text: "Launch plan" } },
      ]),
      quoteOf(austin),
    ]);

    expect(outsidePairMentionIds(content, PAIR)).toStrictEqual([]);
  });
});

describe("[zero.client] message mentions of people outside the DM", () => {
  it.effect(
    "keeps the workspace members a new message names, and shows the message as before",
    Effect.fn(
      function* () {
        const id = yield* sendToFabia(NAMING_AUSTIN);

        expect(yield* storedMessage(id)).toEqual({
          content: STORED_NAMING_AUSTIN,
          mentionedOutsideMemberIds: [AUSTIN_MEMBER_ID],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps nothing for a message that names nobody else",
    Effect.fn(
      function* () {
        const id = yield* sendToFabia(PLAIN);

        expect(yield* storedMessage(id)).toEqual({
          content: PLAIN,
          mentionedOutsideMemberIds: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "follows an edit: a mention that is added is kept, one that is removed is forgotten",
    Effect.fn(
      function* () {
        const id = yield* sendToFabia(PLAIN);

        yield* runMutator(messageClientMutators.edit, {
          args: { id, content: NAMING_AUSTIN },
          ctx: BRUNO_CTX,
        });

        expect(yield* storedMessage(id)).toEqual({
          content: STORED_NAMING_AUSTIN,
          mentionedOutsideMemberIds: [AUSTIN_MEMBER_ID],
        });

        yield* runMutator(messageClientMutators.edit, {
          args: { id, content: PLAIN },
          ctx: BRUNO_CTX,
        });

        expect(yield* storedMessage(id)).toEqual({
          content: PLAIN,
          mentionedOutsideMemberIds: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
