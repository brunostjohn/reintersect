import type { ConnectOp } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import {
  BLOCK_SUMMARY_AT_INSERT,
  connectBlockNode,
  renderConnectBlock,
  seedConnectBlock,
  seedConnectBlockApp,
} from "#connect/blocks/testFixtures";
import {
  appendSourceMessage,
  applyDiscord,
  createDiscordOriginMessage,
  createSourcePost,
  DISCORD_PEER_ID,
  DISCORD_TEST_NOW,
  DiscordDeliveryTestLayer,
  discordReplicaFor,
  HOST_TEAM_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import { ApplyOutcome } from "#connect/types";

const messageDelivery = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, objectKind: "message", targetPeerId: DISCORD_PEER_ID },
      orderBy: { id: "desc" },
    }),
  );

const deliverMessage = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(messageDelivery(sourceRowId, op), applyDiscord);

describe("DiscordApplier chat messages", () => {
  it.effect("posts a chat message to the channel through the webhook exactly once", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const { commentId } = yield* appendSourceMessage({ text: "Shipping on Thursday." });
      const delivery = yield* messageDelivery(commentId, "insert");
      const first = yield* applyDiscord(delivery);
      const again = yield* applyDiscord(delivery);
      const posted = yield* emulator.webhookMessages(channel.id);
      const { object, replica } = yield* discordReplicaFor(commentId);

      expect(first).toEqual(ApplyOutcome.delivered());
      expect(again).toEqual(ApplyOutcome.skipped({ reason: "already_applied" }));
      expect(Array.map(posted, ({ content }) => content)).toEqual([
        expect.stringContaining("Shipping on Thursday."),
      ]);
      expect(object).toMatchObject({ rootObjectId: null, parentObjectId: null });
      expect(replica).toMatchObject({
        chatMessageId: posted[0]?.id,
        chatAnchorId: posted[0]?.id,
        chatThreadId: null,
        state: "live",
      });
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("posts an inline reply in the channel and pings the person it replies to", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setupDiscordConnection("launch");
      const question = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Is the pricing page live?",
      });
      const origin = yield* createDiscordOriginMessage({
        messageId: question.id,
        authorUserId: people.grace.id,
        authorName: "Grace Hopper",
      });
      const { commentId } = yield* appendSourceMessage({
        text: "Going live at noon.",
        replyToMessageId: origin.commentId,
      });
      const outcome = yield* deliverMessage(commentId, "insert");
      const [reply] = yield* emulator.webhookMessages(channel.id);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(reply?.content).toContain(`-# Replying to <@${people.grace.id}>`);
      expect(reply?.content).toContain("Going live at noon.");
      expect(reply?.allowedMentions).toEqual(
        Option.some({ parse: [], users: [people.grace.id], roles: [] }),
      );
      expect(yield* emulator.threads(channel.id)).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("starts a thread on the conversation's first message for a pane reply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setupDiscordConnection("launch");
      const anchor = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Pricing copy is ready.",
      });
      const origin = yield* createDiscordOriginMessage({
        messageId: anchor.id,
        authorUserId: people.grace.id,
        authorName: "Grace Hopper",
      });
      const { postId } = yield* createSourcePost({ text: "Pricing" });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: origin.commentId },
        data: { postId, filing: "machine" },
      });

      const { commentId } = yield* appendSourceMessage({ text: "Approved.", postId });
      const outcome = yield* deliverMessage(commentId, "insert");
      const threads = yield* emulator.threads(channel.id);
      const inThread = yield* emulator.webhookMessages(anchor.id);
      const { replica } = yield* discordReplicaFor(commentId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(Array.map(threads, ({ id, name }) => ({ id, name }))).toEqual([
        { id: anchor.id, name: "Launch plan" },
      ]);
      expect(Array.map(inThread, ({ content }) => content)).toEqual([
        expect.stringContaining("Approved."),
      ]);
      expect(replica).toMatchObject({ chatThreadId: anchor.id, chatAnchorId: anchor.id });
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("edits and deletes a chat message through the webhook", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const { commentId } = yield* appendSourceMessage({ text: "Draft copy" });
      const insert = yield* messageDelivery(commentId, "insert");

      yield* applyDiscord(insert);
      yield* db.connectDelivery.update({
        where: { id: insert.id },
        data: { state: "delivered", finishedAt: new Date(DISCORD_TEST_NOW) },
      });
      yield* db.teamMessageBoardPostComment.update({
        where: { id: commentId },
        data: { content: textDocument("Final copy") },
      });

      const edited = yield* deliverMessage(commentId, "update");
      const [message] = yield* emulator.webhookMessages(channel.id);

      yield* db.teamMessageBoardPostComment.delete({ where: { id: commentId } });

      const removed = yield* deliverMessage(commentId, "delete");

      expect(edited).toEqual(ApplyOutcome.delivered());
      expect(message?.content).toContain("Final copy");
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(yield* emulator.webhookMessages(channel.id)).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("shows a block in a chat message with its live summary and follows its changes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
      const blockId = createId();
      const { commentId } = yield* appendSourceMessage({
        text: "Vote before Thursday.",
        content: documentNode([
          paragraphNode([textNode("Vote before Thursday.")]),
          connectBlockNode(app, blockId),
        ]),
      });

      yield* seedConnectBlock({
        app,
        id: blockId,
        teamId: HOST_TEAM_ID,
        postId: null,
        commentId,
        summary: "Ship web? Two of three voted.",
      });

      const insert = yield* messageDelivery(commentId, "insert");

      yield* applyDiscord(insert);
      yield* db.connectDelivery.update({
        where: { id: insert.id },
        data: { state: "delivered", finishedAt: new Date(DISCORD_TEST_NOW) },
      });

      const [posted] = yield* emulator.webhookMessages(channel.id);

      yield* renderConnectBlock({ id: blockId, summary: "Ship web? Approved." });

      const refreshed = yield* deliverMessage(commentId, "update");
      const [edited] = yield* emulator.webhookMessages(channel.id);

      expect(posted?.content).toContain("Ship web? Two of three voted.");
      expect(posted?.content).not.toContain(BLOCK_SUMMARY_AT_INSERT);
      expect(refreshed).toEqual(ApplyOutcome.delivered());
      expect(edited?.content).toContain("Ship web? Approved.");
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});
