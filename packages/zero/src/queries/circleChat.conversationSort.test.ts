import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const SENT_AT = Date.UTC(2026, 9, 9, 9, 0);

const CARDS = [
  { key: "c", titleText: "charlie", minutes: 4 },
  { key: "b2", titleText: "bravo", minutes: 1 },
  { key: "a", titleText: "alpha", minutes: 2 },
  { key: "d", titleText: "delta", minutes: 0 },
  { key: "b1", titleText: "bravo", minutes: 3 },
] as const;

const idOf = (key: string) => `circle-chat-sort-${key}`;

const seedCards = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    CARDS,
    ({ key, titleText, minutes }) =>
      Effect.gen(function* () {
        yield* db.teamMessageBoardPost.create({
          data: {
            id: idOf(key),
            teamId: ALL_HANDS_TEAM_ID,
            title: validParagraphContent,
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
            fromChat: true,
          },
        });
        yield* db.conversationCard.create({
          data: {
            id: idOf(key),
            teamId: ALL_HANDS_TEAM_ID,
            titleText,
            lastMessageAt: new Date(SENT_AT + minutes * 60_000),
          },
        });
      }),
    { discard: true },
  );
});

type PageArgs = Parameters<typeof circleChatQueries.conversations.fn>[0]["args"];

const pageIds = (args: Omit<PageArgs, "teamId" | "tab">) =>
  runZQL(
    circleChatQueries.conversations.fn({
      args: { teamId: ALL_HANDS_TEAM_ID, tab: "all", ...args },
      ctx: fabia,
    }),
  ).pipe(Effect.map((rows) => rows.map(({ id }) => id)));

describe("circleChat.conversations sort", () => {
  it.effect(
    "keeps last activity, newest first, when no sort is given",
    () =>
      Effect.gen(function* () {
        yield* seedCards;

        const first = yield* pageIds({ dir: "backward", limit: 2, start: null });
        const second = yield* pageIds({
          dir: "backward",
          limit: 2,
          start: { id: idOf("b1"), lastMessageAt: SENT_AT + 3 * 60_000 },
        });

        expect(first).toStrictEqual([idOf("c"), idOf("b1")]);
        expect(second).toStrictEqual([idOf("a"), idOf("b2")]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "orders by title text then id, and pages both ways across a repeated title",
    () =>
      Effect.gen(function* () {
        yield* seedCards;

        const ascending = yield* pageIds({
          sort: "titleText",
          dir: "forward",
          limit: 10,
          start: null,
        });
        const descending = yield* pageIds({
          sort: "titleText",
          dir: "backward",
          limit: 10,
          start: null,
        });
        const first = yield* pageIds({
          sort: "titleText",
          dir: "forward",
          limit: 2,
          start: null,
        });
        const next = yield* pageIds({
          sort: "titleText",
          dir: "forward",
          limit: 2,
          start: { id: idOf("b1"), titleText: "bravo" },
        });
        const previous = yield* pageIds({
          sort: "titleText",
          dir: "backward",
          limit: 2,
          start: { id: idOf("c"), titleText: "charlie" },
        });

        expect(ascending).toStrictEqual([idOf("a"), idOf("b1"), idOf("b2"), idOf("c"), idOf("d")]);
        expect(descending).toStrictEqual([idOf("d"), idOf("c"), idOf("b2"), idOf("b1"), idOf("a")]);
        expect(first).toStrictEqual([idOf("a"), idOf("b1")]);
        expect(next).toStrictEqual([idOf("b2"), idOf("c")]);
        expect(previous).toStrictEqual([idOf("b2"), idOf("b1")]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "pages last activity oldest first when the list runs forward",
    () =>
      Effect.gen(function* () {
        yield* seedCards;

        const first = yield* pageIds({ dir: "forward", limit: 3, start: null });
        const next = yield* pageIds({
          dir: "forward",
          limit: 3,
          start: { id: idOf("a"), lastMessageAt: SENT_AT + 2 * 60_000 },
        });

        expect(first).toStrictEqual([idOf("d"), idOf("b2"), idOf("a")]);
        expect(next).toStrictEqual([idOf("b1"), idOf("c")]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
