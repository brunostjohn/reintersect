import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { ProactiveContext } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Match, Option, Ref, Schema, TestClock } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { loadProactiveCard } from "./load.ts";
import { checkSameTopic, everyMemberSees } from "./sameTopic.ts";

const NOW = Date.parse("2026-10-10T12:00:00.000Z");

const MINUTE = 60_000;

const sameAnswer = (calls: Ref.Ref<number>) =>
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Ref.update(calls, (count) => count + 1).pipe(
          Effect.as<CardModelResponse<A>>({
            value: Schema.decodeUnknownOption(request.schema)({
              relation: "same",
              confidence: 0.9,
            }),
            costUsd: Option.some(0.01),
          }),
        ),
    }),
  );

const withLayer = <A, E, R>(test: (calls: Ref.Ref<number>) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make(0);

    return yield* test(calls).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          MeilisearchTestLayer,
          RedisTestLayer,
          AiObservabilityDisabled,
          sameAnswer(calls),
        ),
      ),
    );
  });

const circle = Effect.fn("test.sameTopic.circle")(function* () {
  const db = yield* PrismaService;

  const slug = `circle-${createId()}`;
  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: slug,
      slug,
      emoji: "💬",
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
    select: { id: true },
  });

  return team.id;
});

const connect = Effect.fn("test.sameTopic.connect")(function* (
  teamId: string,
  kind: "reintersect" | "slack" | "forum",
) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });

  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        connectionId: connection.id,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId,
        displayName: "Ours",
      },
      {
        connectionId: connection.id,
        kind: kind === "forum" ? "discord" : kind,
        role: "peer",
        status: "active",
        displayName: "Theirs",
        chatChannelKind: Match.value(kind).pipe(
          Match.when("slack", () => "text" as const),
          Match.when("forum", () => "forum" as const),
          Match.orElse(() => null),
        ),
      },
    ],
  });
});

interface ConversationOptions {
  readonly teamId: string;
  readonly title: string;
  readonly texts: ReadonlyArray<string>;
}

const conversation = Effect.fn("test.sameTopic.conversation")(function* ({
  teamId,
  title,
  texts,
}: ConversationOptions) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(title),
      content: textDocument(title),
      fromChat: true,
    },
    select: { id: true },
  });

  yield* db.conversationCard.create({
    data: { id: post.id, teamId, titleText: title, lastMessageAt: new Date(NOW - MINUTE) },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(texts, (text, index) => ({
      id: createId(),
      teamId,
      postId: post.id,
      authorId: BRUNO_MEMBER_ID,
      filing: "machine" as const,
      content: textDocument(text),
      createdAt: new Date(NOW - (texts.length - index) * MINUTE),
    })),
  });

  return post.id;
});

const contextFor = Effect.fn("test.sameTopic.context")(function* (postId: string) {
  const loaded = yield* loadProactiveCard({ teamId: ALL_HANDS_TEAM_ID, postId });
  const { card, conversation: current } = Option.getOrThrow(loaded);

  return {
    circle: { teamId: ALL_HANDS_TEAM_ID, organizationId: REINTERSECT_ORG_ID, kind: "chat" },
    card,
    conversation: current,
    requestKey: `same_topic-${postId}`,
    nowMs: NOW,
    privacy: false,
  } satisfies ProactiveContext;
});

const pricingHere = conversation({
  teamId: ALL_HANDS_TEAM_ID,
  title: "Pricing page launch",
  texts: ["when does the pricing page go live?"],
});

const pricingIn = (teamId: string) =>
  conversation({
    teamId,
    title: "Pricing page launch",
    texts: ["the board wants the pricing page out before the Acme renewal"],
  });

describe("checkSameTopic", () => {
  it.effect(
    "logs only the other conversation's id, never its messages",
    () =>
      withLayer((calls) =>
        Effect.gen(function* () {
          const meilisearch = yield* MeilisearchTest;

          yield* TestClock.setTime(NOW);

          const here = yield* pricingHere;
          const there = yield* pricingIn(yield* circle());

          yield* meilisearch.setSearchResponses([[{ id: there }]]);

          const check = yield* checkSameTopic(yield* contextFor(here));

          expect(yield* Ref.get(calls)).toBe(1);
          expect(check.verdict._tag).toBe("Speak");
          expect(check.input).toEqual({
            a: expect.objectContaining({ id: here }),
            b: { id: there },
          });
          expect(JSON.stringify(check.input)).not.toContain("Acme renewal");
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "never reads a circle whose chat is off because it's connected to a Discord forum",
    () =>
      withLayer((calls) =>
        Effect.gen(function* () {
          const meilisearch = yield* MeilisearchTest;

          yield* TestClock.setTime(NOW);

          const shared = yield* circle();

          yield* connect(shared, "forum");

          const here = yield* pricingHere;
          const there = yield* pricingIn(shared);

          yield* meilisearch.setSearchResponses([[{ id: there }]]);

          const check = yield* checkSameTopic(yield* contextFor(here));

          expect(yield* Ref.get(calls)).toBe(0);
          expect(check.verdict).toEqual({ _tag: "Silent", reason: "no_candidate" });
        }),
      ),
    { timeout: 60_000 },
  );
});

describe("everyMemberSees", () => {
  it.effect(
    "names the other circle only when every member here is in it and nobody outside reads here",
    () =>
      withLayer(() =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const members = yield* db.teamMember.findMany({
            where: { teamId: ALL_HANDS_TEAM_ID, disabled: false },
            select: { memberId: true },
          });
          const everyone = yield* circle();
          const some = yield* circle();

          yield* db.teamMember.createMany({
            data: [
              ...Array.map(members, ({ memberId }) => ({
                teamId: everyone,
                memberId,
                role: "member" as const,
              })),
              ...Array.map(Array.take(members, 1), ({ memberId }) => ({
                teamId: some,
                memberId,
                role: "member" as const,
              })),
            ],
          });

          expect(members.length).toBeGreaterThan(1);
          expect(yield* everyMemberSees(ALL_HANDS_TEAM_ID, everyone)).toBe(true);
          expect(yield* everyMemberSees(ALL_HANDS_TEAM_ID, some)).toBe(false);

          yield* connect(ALL_HANDS_TEAM_ID, "slack");

          expect(yield* everyMemberSees(ALL_HANDS_TEAM_ID, everyone)).toBe(false);
        }),
      ),
    { timeout: 60_000 },
  );
});
