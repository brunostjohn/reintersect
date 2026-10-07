import type { CallSummary } from "@reintersect/calls";
import type { ConnectDelivery, Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest } from "@reintersect/effect/test";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { retireOpenChatCallCards, retireOriginCallCards } from "#connect/calls/retireCards";
import {
  applyDiscord,
  CONNECTION_ID,
  createSourcePost,
  DISCORD_PEER_ID,
  DISCORD_TEST_NOW,
  DiscordDeliveryTestLayer,
  deliverToDiscord,
  discordReplicaFor,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import { ApplyOutcome } from "#connect/types";

const CALL_ID = "discord-call";

const minutesAgo = (minutes: number) => new Date(DISCORD_TEST_NOW - minutes * 60_000);

const RetireTestLayer = Layer.merge(
  DiscordDeliveryTestLayer,
  Layer.succeed(Slack, Slack.make(makeSlackStub())),
);

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing ships on Thursday",
  overview: { text: "Both teams agreed the pricing page ships on Thursday.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [{ text: "Send the final copy.", owner: "m1", due: "2026-10-02", cites: ["s1"] }],
  topics: [
    {
      title: "Ship date",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "The page ships on Thursday.", cites: ["s1"] }],
    },
  ],
};

const pending = (where: Prisma.ConnectDeliveryWhereInput) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { ...where, targetPeerId: DISCORD_PEER_ID, state: "pending" },
      orderBy: { id: "asc" },
    }),
  );

const applyAndFinish = (delivery: ConnectDelivery) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const outcome = yield* applyDiscord(delivery);

    yield* db.connectDelivery.update({ where: { id: delivery.id }, data: { state: "delivered" } });

    return { delivery, outcome };
  });

const sharedConversation = Effect.gen(function* () {
  const seeded = yield* setupDiscordConnection("launch");
  const { postId } = yield* createSourcePost({ text: "Pricing" });

  yield* deliverToDiscord(postId, "insert");

  const { replica } = yield* discordReplicaFor(postId);

  return { ...seeded, postId, anchorId: replica.chatMessageId ?? "" };
});

const botMessages = (channelId: string) =>
  Effect.flatMap(DiscordEmulator, (emulator) =>
    Effect.map(emulator.messages(channelId), (messages) =>
      Array.filter(messages, ({ webhook }) => Option.isNone(webhook)),
    ),
  );

const parentChannelCards = (channelId: string) =>
  Effect.map(
    botMessages(channelId),
    Array.filter(({ embeds }) => embeds.length > 0),
  );

const decide = (postId: string, decisionId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostDecisionRun.create({
      data: { id: `${decisionId}-run`, postId, status: "published" },
    });
    yield* db.teamMessageBoardPostDecision.create({
      data: {
        id: decisionId,
        postId,
        sourceRunId: `${decisionId}-run`,
        titleText: "Ship the digest on Thursday",
        summaryText: "The beta cohort is ready.",
        document: textDocument("The beta cohort is ready."),
        resolvedById: BRUNO_MEMBER_ID,
        crossable: true,
      },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { currentDecisionId: decisionId },
    });
  });

const createCall = (postId: string, data: Partial<Prisma.CallUncheckedCreateInput> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.create({
      data: {
        id: CALL_ID,
        organizationId: REINTERSECT_ORG_ID,
        teamId: HOST_TEAM_ID,
        postId,
        createdById: BRUNO_MEMBER_ID,
        status: "live",
        startedAt: minutesAgo(45),
        title: "Pricing sync",
        shareToken: "discord-call-share",
        roomName: "call_discord-call",
        participants: {
          create: [
            {
              kind: "member",
              identity: `member:${BRUNO_MEMBER_ID}`,
              memberId: BRUNO_MEMBER_ID,
              firstJoinedAt: minutesAgo(45),
            },
          ],
        },
        ...data,
      },
    }),
  );

describe("Discord resolution card", () => {
  it.effect("posts the resolved card in a new thread and checks the anchor", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const posthog = yield* PosthogTest;

      const { channel, postId, anchorId } = yield* sharedConversation;

      yield* decide(postId, "decision-one");

      const { outcome } = yield* Effect.flatMap(
        pending({ objectKind: "decision" }),
        applyAndFinish,
      );
      const [thread] = yield* emulator.threads(channel.id);
      const [card] = yield* botMessages(anchorId);
      const anchorReactions = yield* emulator.reactions(channel.id, anchorId);
      const posted = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_decision_card_posted",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(thread?.id).toBe(anchorId);
      expect(yield* parentChannelCards(channel.id)).toEqual([]);
      expect(JSON.stringify(card?.embeds)).toContain("Resolved");
      expect(JSON.stringify(card?.embeds)).toContain("**Ship the digest on Thursday**");
      expect(JSON.stringify(card?.components)).toContain("View the decision");
      expect(card?.allowedMentions).toEqual(Option.some({ parse: [], users: [], roles: [] }));
      expect(JSON.stringify(card?.components)).toContain(`${postId}#decision`);
      expect(Array.map(anchorReactions, ({ emoji }) => emoji.name)).toEqual(["✅"]);
      expect(Array.map(posted, ({ properties }) => properties)).toMatchObject([
        { target_connection_id: CONNECTION_ID, peer_kind: "discord" },
      ]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("edits the card to reopened and takes the check back", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, postId, anchorId } = yield* sharedConversation;

      yield* decide(postId, "decision-one");
      yield* Effect.flatMap(pending({ objectKind: "decision" }), applyAndFinish);
      yield* db.teamMessageBoardPost.update({
        where: { id: postId },
        data: { currentDecisionId: null, latestDecisionRunId: null },
      });

      const { outcome } = yield* Effect.flatMap(
        pending({ objectKind: "decision" }),
        applyAndFinish,
      );
      const cards = yield* botMessages(anchorId);
      const anchorReactions = yield* emulator.reactions(channel.id, anchorId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(cards).toHaveLength(1);
      expect(JSON.stringify(cards[0]?.embeds)).toContain("Reopened");
      expect(anchorReactions).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});

describe("Discord call cards", () => {
  it.effect("posts a live call card with a join link and retires it on disconnect", () =>
    Effect.gen(function* () {
      const { channel, postId, anchorId } = yield* sharedConversation;

      yield* createCall(postId);

      const { outcome } = yield* Effect.flatMap(
        pending({ sourceRowId: CALL_ID, objectKind: "call" }),
        applyAndFinish,
      );
      const [card] = yield* botMessages(anchorId);

      yield* retireOriginCallCards({ connectionId: CONNECTION_ID, originPeerId: HOST_PEER_ID });

      const [retired] = yield* botMessages(anchorId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(yield* parentChannelCards(channel.id)).toEqual([]);
      expect(JSON.stringify(card?.embeds)).toContain("Pricing sync");
      expect(JSON.stringify(card?.embeds)).toContain("Live now");
      expect(JSON.stringify(card?.components)).toContain("Join the call");
      expect(JSON.stringify(card?.components)).toContain("/call/discord-call-share");
      expect(retired?.id).toBe(card?.id);
      expect(JSON.stringify(retired?.components)).not.toContain("Join the call");
      expect(JSON.stringify(retired?.components)).toContain("View in full");
    }).pipe(Effect.provide(RetireTestLayer)),
  );

  it.effect("retires one Discord peer's open cards through the chat entry point", () =>
    Effect.gen(function* () {
      const { postId, anchorId } = yield* sharedConversation;

      yield* createCall(postId);
      yield* Effect.flatMap(pending({ sourceRowId: CALL_ID, objectKind: "call" }), applyAndFinish);
      yield* retireOpenChatCallCards({ chatPeerId: DISCORD_PEER_ID, originPeerId: "another-peer" });

      const [untouched] = yield* botMessages(anchorId);

      yield* retireOpenChatCallCards({ chatPeerId: DISCORD_PEER_ID });

      const [retired] = yield* botMessages(anchorId);

      expect(JSON.stringify(untouched?.components)).toContain("Join the call");
      expect(JSON.stringify(retired?.components)).not.toContain("Join the call");
    }).pipe(Effect.provide(RetireTestLayer)),
  );

  it.effect("posts the summary under the card and removes it with the recap", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, anchorId } = yield* sharedConversation;

      yield* createCall(postId, { status: "ended", endedAt: minutesAgo(3) });
      yield* Effect.flatMap(pending({ sourceRowId: CALL_ID, objectKind: "call" }), applyAndFinish);
      yield* db.call.update({
        where: { id: CALL_ID },
        data: { processingStatus: "ready", summary: SUMMARY, summaryAt: minutesAgo(1) },
      });

      const posted = yield* Effect.flatMap(
        pending({ sourceRowId: CALL_ID, objectKind: "callSummary" }),
        applyAndFinish,
      );
      const [, summary] = yield* botMessages(anchorId);

      yield* db.call.update({ where: { id: CALL_ID }, data: { recapDeletedAt: minutesAgo(0) } });

      const removed = yield* Effect.flatMap(
        pending({ sourceRowId: CALL_ID, objectKind: "callSummary" }),
        applyAndFinish,
      );
      const remaining = yield* botMessages(anchorId);

      expect(posted.outcome).toEqual(ApplyOutcome.delivered());
      expect(JSON.stringify(summary?.embeds)).toContain("Pricing ships on Thursday");
      expect(JSON.stringify(summary?.embeds)).toContain("**Agreed**");
      expect(JSON.stringify(summary?.embeds)).toContain("Send the final copy.");
      expect(JSON.stringify(summary?.embeds)).toContain("1 agreed · 1 next step · 1 topic");
      expect(removed.outcome).toEqual(ApplyOutcome.delivered());
      expect(remaining).toHaveLength(1);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});
