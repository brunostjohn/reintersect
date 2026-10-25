import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { loadOpenExternalItems } from "./openExternalItems.ts";

const PERSON_ID = "open-items-person-sam";

const seedCircleItems = Effect.fn("test.openExternalItems.seed")(function* (teamId: string) {
  const db = yield* PrismaService;

  const postId = `open-items-post-${teamId}`;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      authorId: BRUNO_MEMBER_ID,
      teamId,
      title: { type: "doc", content: [] },
      content: { type: "doc", content: [] },
    },
  });
  yield* db.conversationCard.create({ data: { id: postId, teamId, titleText: "Security review" } });
  yield* db.conversationExternalWait.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      personId: PERSON_ID,
      since: new Date("2026-10-20T10:00:00.000Z"),
      why: `Send the questionnaire for ${teamId}`,
      source: "memo",
      sourceRef: `memo-${teamId}:0`,
    },
  });
  yield* db.personPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      personId: PERSON_ID,
      teamId,
      postId,
      text: `Send the order form for ${teamId}`,
      source: "memo",
      sourceKey: `memo:memo-${teamId}:1`,
    },
  });
});

const texts = (items: ReadonlyArray<{ readonly text: string }>) =>
  Array.sort(
    Array.map(items, ({ text }) => text),
    Order.string,
  );

describe("loadOpenExternalItems", () => {
  it.effect("reads only the memo's own circle, never another circle's waits or promises", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.person.create({
        data: {
          id: PERSON_ID,
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name: "Sam Lee",
          normalizedName: "sam lee",
        },
      });
      yield* seedCircleItems(ALL_HANDS_TEAM_ID);
      yield* seedCircleItems(FABIA_TEAM_ID);

      const options = { organizationId: REINTERSECT_ORG_ID, personIds: [PERSON_ID] };
      const circle = yield* loadOpenExternalItems({
        ...options,
        scope: { _tag: "circle", teamId: ALL_HANDS_TEAM_ID },
      });
      const pair = yield* loadOpenExternalItems({
        ...options,
        scope: { _tag: "pair", memberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID] },
      });
      const everywhere = yield* loadOpenExternalItems(options);

      expect(texts(circle)).toStrictEqual([
        `Send the order form for ${ALL_HANDS_TEAM_ID}`,
        `Send the questionnaire for ${ALL_HANDS_TEAM_ID}`,
      ]);
      expect(pair).toStrictEqual([]);
      expect(everywhere).toHaveLength(4);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
