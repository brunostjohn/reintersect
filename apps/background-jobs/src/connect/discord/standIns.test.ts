import type { ConnectOp, Prisma } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  ACTOR_IDENTITY_SELECT,
  PrismaService,
  PrismaTransactionClientService,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { actorIdentity } from "@reintersect/effect/utils";
import {
  documentNode,
  MentionIdSchema,
  makeMentionNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Option, Order } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  appendSourceMessage,
  applyDiscord,
  CONNECTION_ID,
  createDiscordOriginMessage,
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
import { loadViewableIds, viewableConversationWhere } from "#connect/messages/viewable";
import { UNSHARED_QUOTE_TEXT } from "#connect/testFixtures";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const MESSAGE_STAND_IN = "A message that only shows in Reintersect.";

const WEBHOOK_PATH = /\/webhooks\//u;

const messageDelivery = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectDelivery.findFirstOrThrow({
      where: { sourceRowId, op, objectKind: "message", targetPeerId: DISCORD_PEER_ID },
      orderBy: { id: "desc" },
    }),
  );

const deliverMessage = (sourceRowId: string, op: ConnectOp) =>
  Effect.flatMap(messageDelivery(sourceRowId, op), applyDiscord);

const insertAndFinish = (commentId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const insert = yield* messageDelivery(commentId, "insert");
    const outcome = yield* applyDiscord(insert);

    yield* db.connectDelivery.update({
      where: { id: insert.id },
      data: { state: "delivered", finishedAt: new Date(DISCORD_TEST_NOW) },
    });

    return outcome;
  });

const minutesAgo = (minutes: number) => new Date(DISCORD_TEST_NOW - minutes * 60_000);

const connectedSince = (joinedAt: Date) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.update({ where: { id: DISCORD_PEER_ID }, data: { joinedAt } }),
  );

const conversationWrittenAt = (postId: string, createdAt: Date) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.update({ where: { id: postId }, data: { createdAt } }),
  );

const messageWrittenAt = (commentId: string, createdAt: Date) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.update({ where: { id: commentId }, data: { createdAt } }),
  );

const setContent = (commentId: string, content: JSONContent) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.update({ where: { id: commentId }, data: { content } }),
  );

const pendingDecision = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.findFirstOrThrow({
    where: { objectKind: "decision", targetPeerId: DISCORD_PEER_ID, state: "pending" },
    orderBy: { id: "asc" },
  }),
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

const chatConversation = (title: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* ensureAgentActor;

    const { postId } = yield* createSourcePost({ text: title });

    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: {
        fromChat: true,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        title: documentNode([paragraphNode()]),
        aiGeneratedTitle: title,
      },
    });

    return postId;
  });

const inTransaction = <A, E, R>(write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.$transaction(
      Effect.serviceOptional(PrismaTransactionClientService).pipe(
        Effect.orDie,
        Effect.flatMap(write),
      ),
    ),
  );

const deleteConversation = (postId: string) =>
  Effect.flatMap(CircleTimelineWriter, (writer) =>
    inTransaction((tx) => writer.deleteConversation({ tx, postId })),
  );

const quoted = (messageId: string, words: string): JSONContent => ({
  type: "quote",
  attrs: {
    source: { kind: "reply", id: messageId },
    anchor: { exact: "The", prefix: "", suffix: "", start: 0 },
  },
  content: [paragraphNode([textNode(words)])],
});

const emojiNames = (reactions: ReadonlyArray<{ readonly emoji: { readonly name: string } }>) =>
  Array.sort(
    Array.map(reactions, ({ emoji }) => emoji.name),
    Order.string,
  );

const resolvedChatConversation = Effect.gen(function* () {
  const seeded = yield* setupDiscordConnection("launch");
  const postId = yield* chatConversation("Pricing page");
  const { commentId } = yield* appendSourceMessage({ text: "Can we ship on Thursday?", postId });

  yield* insertAndFinish(commentId);

  const { replica } = yield* discordReplicaFor(commentId);

  yield* decide(postId, "decision-chat");

  const outcome = yield* Effect.flatMap(pendingDecision, applyDiscord);

  return { ...seeded, postId, commentId, anchorId: replica.chatMessageId ?? "", outcome };
});

const botCards = (channelId: string) =>
  Effect.flatMap(DiscordEmulator, (emulator) =>
    Effect.map(
      emulator.messages(channelId),
      Array.filter(({ webhook, embeds }) => Option.isNone(webhook) && embeds.length > 0),
    ),
  );

const scopeContext = Effect.gen(function* () {
  const db = yield* PrismaService;

  const sourcePeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
    where: { id: HOST_PEER_ID },
  });
  const targetPeer = yield* db.teamConnectionPeer.findUniqueOrThrow({
    where: { id: DISCORD_PEER_ID },
  });

  return {
    connection: {
      id: CONNECTION_ID,
      hostPeerId: HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      linkNonce: "nonce",
    },
    sourcePeer,
    targetPeer,
  };
});

describe("DiscordApplier stand-ins", () => {
  it.effect("posts one line that links to the message, then follows its edit and delete", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const { commentId } = yield* appendSourceMessage({ text: "Draft copy" });

      yield* setContent(commentId, documentNode([{ type: "horizontalRule" }]));

      const posted = yield* insertAndFinish(commentId);
      const [standIn] = yield* emulator.webhookMessages(channel.id);

      yield* setContent(commentId, textDocument("Final copy"));

      const edited = yield* deliverMessage(commentId, "update");
      const [message] = yield* emulator.webhookMessages(channel.id);

      yield* db.teamMessageBoardPostComment.delete({ where: { id: commentId } });

      const removed = yield* deliverMessage(commentId, "delete");

      expect(posted).toEqual(ApplyOutcome.delivered());
      expect(standIn?.content).toContain(`${MESSAGE_STAND_IN} [View in Reintersect](<`);
      expect(standIn?.content).toContain(
        `message=${commentId}&from=discord_card#chat-${commentId}>)`,
      );
      expect(standIn?.content).toContain(`message=${commentId}#chat-${commentId}>)`);
      expect(standIn?.content).not.toContain("(empty)");
      expect(edited).toEqual(ApplyOutcome.delivered());
      expect(message?.id).toBe(standIn?.id);
      expect(message?.content).toContain("Final copy");
      expect(message?.content).not.toContain(MESSAGE_STAND_IN);
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(yield* emulator.webhookMessages(channel.id)).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("sends the stand-in when Discord refuses a message, once per content", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const { commentId } = yield* appendSourceMessage({ text: "Shipping on Thursday." });

      yield* emulator.failNext({ status: 400, code: 50_035, path: WEBHOOK_PATH });

      const posted = yield* insertAndFinish(commentId);
      const [first] = yield* emulator.webhookMessages(channel.id);

      yield* setContent(commentId, textDocument("Shipping on Friday."));
      yield* emulator.failNext({ status: 400, code: 50_006, path: WEBHOOK_PATH });

      const edited = yield* deliverMessage(commentId, "update");
      const again = yield* deliverMessage(commentId, "update");
      const messages = yield* emulator.webhookMessages(channel.id);

      expect(posted).toEqual(ApplyOutcome.delivered());
      expect(first?.content).toContain(MESSAGE_STAND_IN);
      expect(first?.content).not.toContain("Shipping on Thursday.");
      expect(edited).toEqual(ApplyOutcome.delivered());
      expect(again).toEqual(ApplyOutcome.skipped({ reason: "unchanged" }));
      expect(Array.map(messages, ({ id }) => id)).toEqual([first?.id]);
      expect(messages[0]?.content).toContain(MESSAGE_STAND_IN);
      expect(messages[0]?.content).not.toContain("Shipping on Friday.");
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("adopts a stand-in an earlier attempt landed instead of posting it twice", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const { commentId } = yield* appendSourceMessage({ text: "Shipping on Thursday." });
      const insert = yield* messageDelivery(commentId, "insert");

      yield* emulator.failNext({ status: 400, code: 50_035, path: WEBHOOK_PATH });
      yield* applyDiscord(insert);

      const { replica } = yield* discordReplicaFor(commentId);

      yield* db.connectReplica.update({
        where: { id: replica.id },
        data: { chatMessageId: null, chatAnchorId: null, contentHash: null },
      });

      const outcome = yield* applyDiscord({
        ...insert,
        attemptStartedAt: new Date(DISCORD_TEST_NOW),
      });
      const messages = yield* emulator.webhookMessages(channel.id);
      const adopted = yield* discordReplicaFor(commentId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(messages).toHaveLength(1);
      expect(messages[0]?.content).toContain(MESSAGE_STAND_IN);
      expect(adopted.replica.chatMessageId).toBe(replica.chatMessageId);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("names a quoted message's author with a link, unless it predates the connection", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, guild } = yield* setupDiscordConnection("launch");

      yield* connectedSince(minutesAgo(20));

      const author = yield* db.actor.findUniqueOrThrow({
        where: { id: BRUNO_MEMBER_ID },
        select: ACTOR_IDENTITY_SELECT,
      });
      const mirrored = yield* appendSourceMessage({ text: "The page ships on Thursday." });
      const earlier = yield* appendSourceMessage({ text: "The copy is final." });
      const old = yield* appendSourceMessage({ text: "The old plan stays here." });

      yield* messageWrittenAt(mirrored.commentId, minutesAgo(60));
      yield* messageWrittenAt(old.commentId, minutesAgo(60));
      yield* insertAndFinish(mirrored.commentId);

      const { replica } = yield* discordReplicaFor(mirrored.commentId);
      const reply = yield* appendSourceMessage({ text: "Agreed." });

      yield* setContent(
        reply.commentId,
        documentNode([
          quoted(mirrored.commentId, "The page ships on Thursday."),
          quoted(earlier.commentId, "The copy is final."),
          quoted(old.commentId, "The old plan stays here."),
          paragraphNode([textNode("Agreed.")]),
        ]),
      );
      yield* insertAndFinish(reply.commentId);

      const posted = yield* emulator.webhookMessages(channel.id);
      const content = Array.join(
        Array.filterMap(posted, (message) =>
          Option.liftPredicate(message.content, (text) => text.includes("Agreed.")),
        ),
        "\n",
      );
      const { name } = actorIdentity(author);
      const inChannel = `https://discord.com/channels/${guild.id}/${channel.id}/${replica.chatMessageId}`;

      expect(content).toContain(`> [${name}](<${inChannel}>)\n> The page ships on Thursday.`);
      expect(content).toContain(
        `message=${earlier.commentId}&from=discord_card#chat-${earlier.commentId}>)\n> The copy is final.`,
      );
      expect(content).not.toContain("Quoting a reply");
      expect(content).toContain(`> ${UNSHARED_QUOTE_TEXT}`);
      expect(content).not.toContain("The old plan stays here.");
      expect(content).not.toContain(old.commentId);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("names a thread after the title Reintersect gave a chat conversation", () =>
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
      const postId = yield* chatConversation("Pricing page copy");

      yield* db.teamMessageBoardPostComment.update({
        where: { id: origin.commentId },
        data: { postId, filing: "machine" },
      });

      const { commentId } = yield* appendSourceMessage({ text: "Approved.", postId });
      const outcome = yield* deliverMessage(commentId, "insert");
      const threads = yield* emulator.threads(channel.id);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(Array.map(threads, ({ id, name }) => ({ id, name }))).toEqual([
        { id: anchor.id, name: "Pricing page copy" },
      ]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});

describe("a Decision on a conversation born in the chat, in Discord", () => {
  it.effect("posts the card in the thread of its first mirrored message and checks it", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, postId, anchorId, outcome } = yield* resolvedChatConversation;
      const [thread] = yield* emulator.threads(channel.id);
      const [card] = yield* botCards(anchorId);
      const reactions = yield* emulator.reactions(channel.id, anchorId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(thread).toMatchObject({ id: anchorId, name: "Pricing page" });
      expect(yield* botCards(channel.id)).toEqual([]);
      expect(JSON.stringify(card?.embeds)).toContain("**Ship the digest on Thursday**");
      expect(JSON.stringify(card?.components)).toContain(`/c/${postId}#decision`);
      expect(emojiNames(reactions)).toEqual(["✅"]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("keeps the check when another reaction on that message is taken back", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, commentId, anchorId } = yield* resolvedChatConversation;
      const bruno = yield* db.teamMember.create({
        data: { teamId: HOST_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "owner" },
      });
      const rocket = yield* db.teamMessageBoardPostCommentReaction.create({
        data: { commentId, emoji: "🚀", createdByTeamMemberId: bruno.id },
      });

      yield* deliverToDiscord(rocket.id, "insert");

      const both = yield* emulator.reactions(channel.id, anchorId);

      yield* db.teamMessageBoardPostCommentReaction.delete({ where: { id: rocket.id } });

      const removed = yield* deliverToDiscord(rocket.id, "delete");

      expect(emojiNames(both)).toEqual(Array.sort(["✅", "🚀"], Order.string));
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(emojiNames(yield* emulator.reactions(channel.id, anchorId))).toEqual(["✅"]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("removes the card with its anchor message when that message is deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, commentId, anchorId } = yield* resolvedChatConversation;
      const before = yield* botCards(anchorId);

      yield* db.teamMessageBoardPostComment.delete({ where: { id: commentId } });

      const removed = yield* deliverToDiscord(commentId, "delete");

      expect(before).toHaveLength(1);
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(yield* emulator.webhookMessages(channel.id)).toEqual([]);
      expect(yield* botCards(anchorId)).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("removes the card and takes the check back when the conversation is deleted", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, postId, anchorId } = yield* resolvedChatConversation;

      yield* deleteConversation(postId);

      const removed = yield* deliverToDiscord(postId, "delete");
      const again = yield* deliverToDiscord(postId, "delete");

      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(again).toEqual(ApplyOutcome.skipped({ reason: "already_removed" }));
      expect(yield* botCards(anchorId)).toEqual([]);
      expect(yield* emulator.reactions(channel.id, anchorId)).toEqual([]);
      expect(yield* emulator.webhookMessages(channel.id)).toHaveLength(1);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("posts the card in the channel when none of its messages is mirrored", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");
      const postId = yield* chatConversation("Pricing page");

      yield* decide(postId, "decision-quiet");

      const outcome = yield* Effect.flatMap(pendingDecision, applyDiscord);
      const cards = yield* botCards(channel.id);

      yield* deleteConversation(postId);

      const removed = yield* deliverToDiscord(postId, "delete");

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(cards).toHaveLength(1);
      expect(JSON.stringify(cards[0]?.embeds)).toContain("**Ship the digest on Thursday**");
      expect(JSON.stringify(cards[0]?.components)).toContain(`/c/${postId}#decision`);
      expect(yield* emulator.threads(channel.id)).toEqual([]);
      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(yield* botCards(channel.id)).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("still keeps a Decision home on a conversation the channel never received", () =>
    Effect.gen(function* () {
      yield* setupDiscordConnection("launch");

      const { postId } = yield* createSourcePost({ text: "Pricing" });

      yield* decide(postId, "decision-board");

      expect(yield* Effect.flatMap(pendingDecision, applyDiscord)).toEqual(
        ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE }),
      );
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});

const mentionedConversation = (connectedAt: Date) =>
  Effect.gen(function* () {
    const emulator = yield* DiscordEmulator;

    const { channel } = yield* setupDiscordConnection("launch");

    yield* connectedSince(connectedAt);

    const postId = yield* chatConversation("Pricing page");

    yield* appendSourceMessage({ text: "Can we ship on Thursday?", postId });

    const pointer = yield* appendSourceMessage({ text: "See the conversation" });

    yield* setContent(
      pointer.commentId,
      documentNode([
        paragraphNode([
          textNode("See "),
          makeMentionNode({
            itemType: "post",
            id: MentionIdSchema.make(postId),
            text: "Pricing page",
            emoji: null,
            contextLabel: null,
          }),
        ]),
      ]),
    );
    yield* insertAndFinish(pointer.commentId);

    const posted = yield* emulator.webhookMessages(channel.id);

    return {
      postId,
      content: Array.join(
        Array.map(posted, (message) => message.content),
        "\n",
      ),
    };
  });

describe("what counts as shared for a chat peer", () => {
  it.effect("counts conversations and chat messages the link shows, and nothing else", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setupDiscordConnection("launch");
      yield* connectedSince(minutesAgo(60));

      const context = yield* scopeContext;
      const spoken = yield* chatConversation("Pricing page");
      const said = yield* appendSourceMessage({ text: "Can we ship?", postId: spoken });
      const machineOnly = yield* chatConversation("Summary");
      const summary = yield* appendSourceMessage({
        text: "Here is a summary",
        postId: machineOnly,
      });
      const internal = yield* appendSourceMessage({ text: "Between us" });
      const streamed = yield* createSourcePost({ text: "Deploys" });
      const deployed = yield* appendSourceMessage({ text: "Deployed", postId: streamed.postId });
      const written = yield* createSourcePost({ text: "Board prep" });
      const unfiled = yield* appendSourceMessage({ text: "Morning" });

      yield* db.teamMessageBoardPostComment.update({
        where: { id: summary.commentId },
        data: { authorId: CIRCLE_AGENT_ACTOR_ID },
      });
      yield* db.teamMessageBoardPostComment.update({
        where: { id: internal.commentId },
        data: { internal: true },
      });
      yield* db.appStream.create({
        data: { id: "discord-app-stream", name: "Deploys", teamId: HOST_TEAM_ID },
      });
      yield* db.teamMessageBoardPost.update({
        where: { id: streamed.postId },
        data: { appStreamId: "discord-app-stream" },
      });

      const ids = [
        spoken,
        said.commentId,
        machineOnly,
        summary.commentId,
        internal.commentId,
        streamed.postId,
        deployed.commentId,
        written.postId,
        unfiled.commentId,
      ];
      const fromHost = yield* loadViewableIds({ context, ids });
      const fromDiscord = yield* loadViewableIds({
        context: { ...context, sourcePeer: context.targetPeer },
        ids,
      });

      expect(Array.sort(HashSet.toValues(fromHost), Order.string)).toEqual(
        Array.sort([spoken, said.commentId, written.postId, unfiled.commentId], Order.string),
      );
      expect(HashSet.size(fromDiscord)).toBe(0);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("starts at the connection for anything that was never mirrored", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const start = minutesAgo(20);

      yield* setupDiscordConnection("launch");
      yield* connectedSince(start);

      const context = yield* scopeContext;
      const before = yield* createSourcePost({ text: "Before" });
      const at = yield* createSourcePost({ text: "At" });
      const after = yield* createSourcePost({ text: "After" });
      const saidBefore = yield* appendSourceMessage({ text: "Before" });
      const saidAt = yield* appendSourceMessage({ text: "At" });
      const saidAfter = yield* appendSourceMessage({ text: "After" });
      const derived = yield* chatConversation("Derived later");
      const oldWords = yield* appendSourceMessage({ text: "Old words", postId: derived });
      const fresh = yield* chatConversation("Fresh");
      const newWords = yield* appendSourceMessage({ text: "New words", postId: fresh });

      yield* conversationWrittenAt(at.postId, start);
      yield* conversationWrittenAt(after.postId, minutesAgo(10));
      yield* conversationWrittenAt(derived, minutesAgo(10));
      yield* messageWrittenAt(saidBefore.commentId, minutesAgo(25));
      yield* messageWrittenAt(saidAt.commentId, start);
      yield* messageWrittenAt(oldWords.commentId, minutesAgo(25));

      const viewable = yield* loadViewableIds({
        context,
        ids: [
          before.postId,
          at.postId,
          after.postId,
          saidBefore.commentId,
          saidAt.commentId,
          saidAfter.commentId,
          derived,
          oldWords.commentId,
          fresh,
          newWords.commentId,
        ],
      });
      const allHistory = yield* db.teamMessageBoardPost.findMany({
        where: {
          id: { in: [before.postId, derived] },
          ...viewableConversationWhere({ teamId: HOST_TEAM_ID, since: Option.none() }),
        },
        select: { id: true },
      });

      expect(Array.sort(HashSet.toValues(viewable), Order.string)).toEqual(
        Array.sort(
          [
            at.postId,
            after.postId,
            saidAt.commentId,
            saidAfter.commentId,
            fresh,
            newWords.commentId,
          ],
          Order.string,
        ),
      );
      expect(
        Array.sort(
          Array.map(allHistory, ({ id }) => id),
          Order.string,
        ),
      ).toEqual(Array.sort([before.postId, derived], Order.string));
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("names and links a chat conversation with words since the connection", () =>
    Effect.gen(function* () {
      const { postId, content } = yield* mentionedConversation(minutesAgo(60));

      expect(content).toContain("See [Pricing page](<");
      expect(content).toContain(`/c/${postId}?from=discord_card>)`);
      expect(content).not.toContain("a conversation");
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("names a chat conversation from before the connection neutrally", () =>
    Effect.gen(function* () {
      const { postId, content } = yield* mentionedConversation(new Date(DISCORD_TEST_NOW));

      expect(content).toContain("See a conversation");
      expect(content).not.toContain("Pricing page");
      expect(content).not.toContain(postId);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});
