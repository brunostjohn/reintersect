import { describe, expect, it } from "@effect/vitest";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { DiscordApi } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { actorIdentity } from "@reintersect/effect/utils";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Effect, Exit, Option } from "effect";
import { discordUsername } from "#connect/discord/names";
import {
  appendSourceReply,
  applyDiscord,
  CONNECTION_ID,
  createDiscordOriginPost,
  createSourcePost,
  DISCORD_PEER_ID,
  DISCORD_TEST_NOW,
  DiscordDeliveryTestLayer,
  deliverToDiscord,
  deliveryFor,
  discordReplicaFor,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import {
  ApplyOutcome,
  ConnectApplyPeerTerminalError,
  ConnectApplyRateLimitedError,
} from "#connect/types";

const NO_MENTIONS = Option.some({ parse: [], users: [], roles: [] });

const brunoUsername = Effect.gen(function* () {
  const db = yield* PrismaService;

  const author = yield* db.actor.findUniqueOrThrow({
    where: { id: BRUNO_MEMBER_ID },
    select: ACTOR_IDENTITY_SELECT,
  });

  return discordUsername(actorIdentity(author).name);
});

describe("DiscordApplier posts", () => {
  it.effect("posts a new conversation to a text channel as its author", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const posthog = yield* PosthogTest;

      const { channel, webhook } = yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Shipping on Thursday." });
      const outcome = yield* deliverToDiscord(source.postId, "insert");
      const [posted] = yield* emulator.webhookMessages(channel.id);
      const { replica } = yield* discordReplicaFor(source.postId);
      const username = yield* brunoUsername;
      const events = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_conversation_mirrored",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(posted?.webhook).toEqual(
        Option.some(expect.objectContaining({ webhookId: webhook.id, username })),
      );
      expect(posted?.content).toContain("**Launch plan**");
      expect(posted?.content).toContain("Shipping on Thursday.");
      expect(posted?.content).not.toContain("Some of this only renders in Reintersect");
      expect(posted?.flags).toBe(DiscordApi.MessageFlags.SuppressEmbeds);
      expect(posted?.allowedMentions).toEqual(NO_MENTIONS);
      expect(replica).toMatchObject({
        chatMessageId: posted?.id,
        chatAnchorId: posted?.id,
        chatThreadId: null,
        state: "live",
        contentHash: expect.any(String),
      });
      expect(Array.map(events, ({ properties }) => properties)).toMatchObject([
        { target_connection_id: CONNECTION_ID, direction: "outbound", peer_kind: "discord" },
      ]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("starts a thread on the anchor for the first reply and flattens nested replies", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const first = yield* appendSourceReply({ postId: source.postId, text: "First" });
      const firstOutcome = yield* deliverToDiscord(first.commentId, "insert");
      const nested = yield* appendSourceReply({
        postId: source.postId,
        text: "Nested",
        repliesToId: first.commentId,
      });
      const nestedOutcome = yield* deliverToDiscord(nested.commentId, "insert");
      const anchor = yield* discordReplicaFor(source.postId);
      const threads = yield* emulator.threads(channel.id);
      const threadId = anchor.replica.chatMessageId ?? "";
      const inThread = yield* emulator.webhookMessages(threadId);
      const inChannel = yield* emulator.webhookMessages(channel.id);
      const nestedReplica = yield* discordReplicaFor(nested.commentId);

      expect(firstOutcome).toEqual(ApplyOutcome.delivered());
      expect(nestedOutcome).toEqual(ApplyOutcome.delivered());
      expect(Array.map(threads, ({ id, name }) => ({ id, name }))).toEqual([
        { id: threadId, name: "Launch plan" },
      ]);
      expect(anchor.replica.chatThreadId).toBe(threadId);
      expect(Array.map(inChannel, ({ id }) => id)).toEqual([threadId]);
      expect(Array.map(inThread, ({ content }) => content.includes("Replying to"))).toEqual([
        false,
        true,
      ]);
      expect(inThread[0]?.content).toContain("First");
      expect(nestedReplica.replica).toMatchObject({
        chatThreadId: threadId,
        chatAnchorId: threadId,
        chatMessageId: inThread[1]?.id,
      });
      expect(nestedReplica.object.parentObjectId).not.toBe(nestedReplica.object.rootObjectId);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("opens a forum post with the default tag and replies inside it", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, defaultTagId } = yield* setupDiscordConnection("triage");
      const source = yield* createSourcePost({ text: "Crash on save" });
      const outcome = yield* deliverToDiscord(source.postId, "insert");
      const threads = yield* emulator.threads(channel.id);
      const postThread = Option.getOrThrow(Array.head(threads));
      const reply = yield* appendSourceReply({ postId: source.postId, text: "Fixed it" });
      const replyOutcome = yield* deliverToDiscord(reply.commentId, "insert");
      const inPost = yield* emulator.webhookMessages(postThread.id);
      const { replica } = yield* discordReplicaFor(source.postId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(replyOutcome).toEqual(ApplyOutcome.delivered());
      expect(postThread.name).toBe("Launch plan");
      expect(Option.map(postThread.thread, ({ appliedTags }) => appliedTags)).toEqual(
        Option.some([defaultTagId]),
      );
      expect(inPost[0]?.id).toBe(postThread.id);
      expect(inPost[0]?.content).not.toContain("**Launch plan**");
      expect(inPost[1]?.content).toContain("Fixed it");
      expect(replica).toMatchObject({
        chatMessageId: postThread.id,
        chatAnchorId: postThread.id,
        chatThreadId: postThread.id,
      });
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("skips a reply whose conversation never reached Discord instead of posting it", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });
      const reply = yield* appendSourceReply({ postId: source.postId, text: "Answer" });
      const outcome = yield* deliverToDiscord(reply.commentId, "insert");

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: "parent_not_shared" }));
      expect(yield* emulator.webhookMessages(channel.id)).toEqual([]);
      expect(yield* emulator.threads(channel.id)).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("pings the anchor's author on the first Reintersect reply to a Discord message", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setupDiscordConnection("launch");
      const anchor = yield* emulator.post({
        as: people.grace.id,
        channelId: channel.id,
        content: "Can we ship?",
      });
      const origin = yield* createDiscordOriginPost({
        messageId: anchor.id,
        authorUserId: people.grace.id,
        authorName: "Grace Hopper",
        text: "Can we ship?",
      });
      const first = yield* appendSourceReply({ postId: origin.postId, text: "Yes, Friday" });

      yield* deliverToDiscord(first.commentId, "insert");

      const second = yield* appendSourceReply({ postId: origin.postId, text: "Thanks all" });

      yield* deliverToDiscord(second.commentId, "insert");

      const [ping, plain] = yield* emulator.webhookMessages(anchor.id);

      expect(ping?.content).toContain(`<@${people.grace.id}>`);
      expect(ping?.allowedMentions).toEqual(
        Option.some({ parse: [], users: [people.grace.id], roles: [] }),
      );
      expect(plain?.content).not.toContain("<@");
      expect(plain?.allowedMentions).toEqual(NO_MENTIONS);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("turns a mention of a Discord person into a real ping", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, people } = yield* setupDiscordConnection("launch");
      const grace = yield* db.actor.create({
        data: {
          kind: "external",
          displayName: "Grace Hopper",
          sourcePeerId: DISCORD_PEER_ID,
          externalUserId: people.grace.id,
        },
        select: { id: true },
      });
      const source = yield* createSourcePost({
        text: "",
        content: documentNode([
          paragraphNode([textNode("Over to "), personMentionNode(grace.id, "Grace Hopper")]),
        ]),
      });

      yield* deliverToDiscord(source.postId, "insert");

      const [posted] = yield* emulator.webhookMessages(channel.id);

      expect(posted?.content).toContain(`Over to <@${people.grace.id}>`);
      expect(posted?.allowedMentions).toEqual(
        Option.some({ parse: [], users: [people.grace.id], roles: [] }),
      );
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});

describe("DiscordApplier edits and deletes", () => {
  it.effect("edits the mirrored message and skips an unchanged edit", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Draft" });

      yield* deliverToDiscord(source.postId, "insert");
      yield* db.teamMessageBoardPost.update({
        where: { id: source.postId },
        data: { content: textDocument("Final") },
      });

      const edit = yield* deliveryFor(source.postId, "update");
      const edited = yield* applyDiscord(edit);
      const repeated = yield* applyDiscord(edit);
      const [message] = yield* emulator.webhookMessages(channel.id);

      expect(edited).toEqual(ApplyOutcome.delivered());
      expect(repeated).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(message?.content).toContain("Final");
      expect(message?.content).not.toContain("Draft");
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("unarchives the thread to edit a reply in it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");

      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* appendSourceReply({ postId: source.postId, text: "Old answer" });

      yield* deliverToDiscord(reply.commentId, "insert");

      const { replica } = yield* discordReplicaFor(reply.commentId);
      const threadId = replica.chatThreadId ?? "";

      yield* emulator.updateThread({ threadId, archived: true });
      yield* db.teamMessageBoardPostComment.update({
        where: { id: reply.commentId },
        data: { content: textDocument("New answer") },
      });

      const outcome = yield* deliverToDiscord(reply.commentId, "update");
      const channel = yield* emulator.channel(threadId);
      const [message] = yield* emulator.webhookMessages(threadId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(
        Option.flatMap(channel, ({ thread }) => Option.map(thread, ({ archived }) => archived)),
      ).toEqual(Option.some(false));
      expect(message?.content).toContain("New answer");
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("deletes a conversation and its replies from Discord", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* appendSourceReply({ postId: source.postId, text: "Answer" });

      yield* deliverToDiscord(reply.commentId, "insert");

      const { replica: anchor } = yield* discordReplicaFor(source.postId);

      yield* db.teamMessageBoardPost.delete({ where: { id: source.postId } });

      const outcome = yield* deliverToDiscord(source.postId, "delete");
      const inChannel = yield* emulator.webhookMessages(channel.id);
      const inThread = yield* emulator.webhookMessages(anchor.chatThreadId ?? "");
      const replicas = yield* db.connectReplica.findMany({
        where: { peerId: DISCORD_PEER_ID },
        select: { state: true },
      });

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(inChannel).toEqual([]);
      expect(inThread).toEqual([]);
      expect(Array.map(replicas, ({ state }) => state)).toEqual(["retracted", "retracted"]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});

describe("DiscordApplier recovery", () => {
  it.effect("adopts the message an earlier attempt posted instead of posting twice", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Once only" });
      const delivery = yield* deliveryFor(source.postId, "insert");

      yield* applyDiscord(delivery);

      const { replica } = yield* discordReplicaFor(source.postId);

      yield* db.connectReplica.update({
        where: { id: replica.id },
        data: { chatMessageId: null, chatAnchorId: null, contentHash: null },
      });

      const outcome = yield* applyDiscord({
        ...delivery,
        attemptStartedAt: new Date(DISCORD_TEST_NOW),
      });
      const messages = yield* emulator.webhookMessages(channel.id);
      const adopted = yield* discordReplicaFor(source.postId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(messages).toHaveLength(1);
      expect(adopted.replica.chatMessageId).toBe(replica.chatMessageId);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("adopts a forum post an earlier attempt opened", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("ideas");
      const source = yield* createSourcePost({ text: "Once only" });
      const delivery = yield* deliveryFor(source.postId, "insert");

      yield* applyDiscord(delivery);

      const { replica } = yield* discordReplicaFor(source.postId);

      yield* db.connectReplica.update({
        where: { id: replica.id },
        data: { chatMessageId: null, chatAnchorId: null, chatThreadId: null, contentHash: null },
      });

      const outcome = yield* applyDiscord({
        ...delivery,
        attemptStartedAt: new Date(DISCORD_TEST_NOW),
      });
      const threads = yield* emulator.threads(channel.id);
      const adopted = yield* discordReplicaFor(source.postId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(threads).toHaveLength(1);
      expect(adopted.replica).toMatchObject({
        chatMessageId: replica.chatMessageId,
        chatThreadId: replica.chatMessageId,
      });
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("skips a reply into a locked thread without failing the row", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");

      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const first = yield* appendSourceReply({ postId: source.postId, text: "First" });

      yield* deliverToDiscord(first.commentId, "insert");

      const { replica } = yield* discordReplicaFor(source.postId);

      yield* emulator.updateThread({ threadId: replica.chatThreadId ?? "", locked: true });

      const late = yield* appendSourceReply({ postId: source.postId, text: "Late" });
      const outcome = yield* deliverToDiscord(late.commentId, "insert");

      expect(outcome).toEqual(ApplyOutcome.skipped({ reason: "thread_locked" }));
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("re-creates a lost webhook once, reseals it and posts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, webhook } = yield* setupDiscordConnection("launch");

      yield* emulator.deleteWebhook(webhook.id);

      const source = yield* createSourcePost({ text: "Still here" });
      const outcome = yield* deliverToDiscord(source.postId, "insert");
      const webhooks = yield* emulator.webhooks(channel.id);
      const secret = yield* db.connectChatPeerSecret.findUniqueOrThrow({
        where: { peerId: DISCORD_PEER_ID },
      });
      const [posted] = yield* emulator.webhookMessages(channel.id);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(Array.map(webhooks, ({ id }) => id)).toEqual([secret.webhookId]);
      expect(secret.webhookId).not.toBe(webhook.id);
      expect(Option.map(posted?.webhook ?? Option.none(), ({ webhookId }) => webhookId)).toEqual(
        Option.some(secret.webhookId),
      );
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("keeps a message from a replaced webhook live instead of calling it gone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, webhook } = yield* setupDiscordConnection("launch");
      const early = yield* createSourcePost({ text: "Before the swap" });

      yield* deliverToDiscord(early.postId, "insert");
      yield* emulator.deleteWebhook(webhook.id);

      const later = yield* createSourcePost({ text: "After the swap" });

      yield* deliverToDiscord(later.postId, "insert");
      yield* db.teamMessageBoardPost.update({
        where: { id: early.postId },
        data: { content: textDocument("Edited after the swap") },
      });

      const edited = yield* deliverToDiscord(early.postId, "update");

      yield* db.teamMessageBoardPost.delete({ where: { id: early.postId } });

      const deleted = yield* deliverToDiscord(early.postId, "delete");
      const { replica } = yield* discordReplicaFor(early.postId);
      const contents = Array.map(yield* emulator.messages(channel.id), ({ content }) => content);

      expect(edited).toEqual(ApplyOutcome.skipped({ reason: "webhook_replaced" }));
      expect(deleted).toEqual(ApplyOutcome.skipped({ reason: "webhook_replaced" }));
      expect(replica.state).toBe("live");
      expect(contents).toEqual([
        expect.stringContaining("Before the swap"),
        expect.stringContaining("After the swap"),
      ]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("pauses the lane on a rate limit and the peer when Discord refuses access", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");

      const source = yield* createSourcePost({ text: "Busy" });

      yield* emulator.failNext({ status: 429, retryAfterSeconds: 120, path: /\/webhooks\// });

      const limited = yield* Effect.flip(deliverToDiscord(source.postId, "insert"));

      yield* emulator.failNext({ status: 403, code: 50_013, path: /\/webhooks\// });

      const refused = yield* Effect.exit(deliverToDiscord(source.postId, "insert"));

      const retryAfterMs =
        limited instanceof ConnectApplyRateLimitedError ? limited.retryAfterMs : 0;

      expect(limited).toBeInstanceOf(ConnectApplyRateLimitedError);
      expect(retryAfterMs).toBeGreaterThanOrEqual(120_000);
      expect(refused).toEqual(
        Exit.fail(new ConnectApplyPeerTerminalError({ code: "missing_permissions" })),
      );
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});
