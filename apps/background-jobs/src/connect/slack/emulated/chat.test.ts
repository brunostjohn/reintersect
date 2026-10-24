import type { MessageSource } from "@reintersect/chat-structuring/contract";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  deletedSlackTs,
  editedSlackTs,
  SLACK_EMULATOR_CONNECT_APP,
  SlackEmulator,
} from "@reintersect/effect/test/slackEmulator";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID, runMutator } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, type HashSet, Option } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { structuringSettings } from "#circleChat/config";
import { loadTargets } from "#circleChat/load/request";
import { circleScope } from "#circleChat/testFixtures";
import {
  BLOCK_SUMMARY_AT_INSERT,
  connectBlockNode,
  renderConnectBlock,
  seedConnectBlock,
  seedConnectBlockApp,
} from "#connect/blocks/testFixtures";
import {
  CONNECTION_ID,
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedChatConnectLayer,
  EmulatedConnectLayer,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  ingestSlackEvent,
  postFromSlack,
  SLACK_PEER_ID,
} from "./fixtures";
import { chatInHost, deliveryStates, hostPosts } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const chatMessages = Effect.flatMap(PrismaService, (db) =>
  db.circleStreamEntry
    .findMany({
      where: { teamId: HOST_TEAM_ID, kind: "message" },
      orderBy: { id: "asc" },
      select: {
        message: {
          select: {
            id: true,
            postId: true,
            filing: true,
            replyToMessageId: true,
            content: true,
            author: { select: { kind: true, externalUserId: true } },
            connectReplica: { select: { object: { select: { kind: true } } } },
          },
        },
      },
    })
    .pipe(Effect.map(Array.filterMap(({ message }) => Option.fromNullable(message)))),
);

interface SendOptions {
  readonly text: string;
  readonly postId?: string;
  readonly replyToMessageId?: string;
}

const sendChat = Effect.fn("test.sendChat")(function* ({
  text,
  postId,
  replyToMessageId,
}: SendOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: HOST_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
      replyToMessageId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const fileIntoConversation = Effect.fn("test.fileIntoConversation")(function* (
  messageIds: ReadonlyArray<string>,
) {
  const postId = createId();

  yield* ensureAgentActor;
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: HOST_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: "Pricing page" }],
      placements: Array.map(messageIds, (messageId) => ({ messageId, conversation: "new:N1" })),
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const updateMessage = (
  id: string,
  data: { readonly content?: JSONContent; readonly postId?: string },
) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.update({
      where: { id },
      data: { ...data, ...(data.postId === undefined ? {} : { filing: "corrected" as const }) },
    }),
  );

const botMessages = <Message extends { readonly user: string }>(messages: ReadonlyArray<Message>) =>
  Array.filter(messages, ({ user }) => user === BOT);

describe("Connect 1:1 in a chat circle: Slack into Reintersect", () => {
  it.live(
    "mirrors a Slack message as an unfiled chat message with no conversation and no echo",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const ts = yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });

        yield* drainConnect;

        const [message] = yield* chatMessages;
        const replica = yield* db.connectReplica.findUniqueOrThrow({
          where: { peerId_chatMessageId: { peerId: SLACK_PEER_ID, chatMessageId: ts } },
          select: { chatAnchorId: true, chatThreadId: true, object: { select: { kind: true } } },
        });

        expect(yield* hostPosts).toEqual([]);
        expect(message).toMatchObject({
          postId: null,
          filing: "pending",
          replyToMessageId: null,
          author: { kind: "external", externalUserId: emulator.people.ada.id },
          connectReplica: { object: { kind: "message" } },
        });
        expect(JSON.stringify(message?.content)).toContain("Can we ship the pricing page?");
        expect(replica).toEqual({
          chatAnchorId: ts,
          chatThreadId: null,
          object: { kind: "message" },
        });
        expect(Option.map(yield* emulator.message(channelId, ts), (m) => m.reactions)).toEqual(
          Option.some([]),
        );
        expect(yield* deliveryStates).toEqual([
          {
            objectKind: "post",
            op: "insert",
            state: "delivered",
            lastErrorCode: null,
            targetPeerId: HOST_PEER_ID,
          },
        ]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "files a Slack thread reply into its root's conversation and pins the root",
    () =>
      Effect.gen(function* () {
        yield* connectEmulatedChannel;

        const root = yield* postFromSlack({ as: "ada", text: "Pricing page copy is ready." });

        yield* drainConnect;

        const [rootMessage] = yield* chatMessages;
        const postId = yield* fileIntoConversation([rootMessage?.id ?? ""]);

        yield* postFromSlack({ as: "grace", text: "Looks good to me.", threadTs: root });
        yield* drainConnect;

        const [rootAfter, reply] = yield* chatMessages;

        expect(rootAfter).toMatchObject({ id: rootMessage?.id, postId, filing: "explicit" });
        expect(reply).toMatchObject({
          postId,
          filing: "explicit",
          replyToMessageId: rootMessage?.id,
        });
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "keeps a thread reply on an unfiled root unfiled as an inline reply to it",
    () =>
      Effect.gen(function* () {
        yield* connectEmulatedChannel;

        const root = yield* postFromSlack({ as: "ada", text: "Anyone around Friday?" });

        yield* postFromSlack({ as: "grace", text: "I am.", threadTs: root });
        yield* drainConnect;

        const [rootMessage, reply] = yield* chatMessages;

        expect(rootMessage).toMatchObject({ postId: null, filing: "pending" });
        expect(reply).toMatchObject({
          postId: null,
          filing: "pending",
          replyToMessageId: rootMessage?.id,
        });
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "applies Slack edits and deletes to the chat message without echoing them back",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const ts = yield* postFromSlack({ as: "ada", text: "Ship on Thursday." });

        yield* drainConnect;
        yield* emulator.edit({ as: "ada", channel: channelId, ts, text: "Ship on Friday." });
        yield* ingestSlackEvent({
          event: yield* emulator.lastEvent(editedSlackTs(ts)),
          op: "update",
          objectKind: "post",
          sourceRowId: ts,
          sourceRootId: ts,
        });
        yield* drainConnect;

        const [edited] = yield* chatMessages;

        expect(JSON.stringify(edited?.content)).toContain("Ship on Friday.");

        yield* emulator.remove({ as: "ada", channel: channelId, ts });
        yield* ingestSlackEvent({
          event: yield* emulator.lastEvent(deletedSlackTs(ts)),
          op: "delete",
          objectKind: "post",
          sourceRowId: ts,
          sourceRootId: ts,
        });
        yield* drainConnect;

        expect(yield* chatMessages).toEqual([]);
        expect(
          Array.every(yield* deliveryStates, ({ targetPeerId }) => targetPeerId === HOST_PEER_ID),
        ).toBe(true);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});

describe("Connect 1:1 in a chat circle: Reintersect into Slack", () => {
  it.live(
    "posts a chat message to the channel once, however often it is delivered",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const id = yield* sendChat({ text: "Shipping on Thursday." });

        yield* drainConnect;
        yield* db.connectDelivery.create({
          data: {
            connectionId: CONNECTION_ID,
            sourcePeerId: HOST_PEER_ID,
            targetPeerId: SLACK_PEER_ID,
            objectKind: "message",
            op: "insert",
            sourceRowId: id,
            sourceRootId: id,
          },
        });
        yield* drainConnect;

        const posted = botMessages(yield* emulator.history(channelId));

        expect(posted).toHaveLength(1);
        expect(posted[0]?.text).toContain("Shipping on Thursday.");
        expect(posted[0]?.threadTs).toEqual(Option.none());
        expect(yield* deliveryStates).toEqual([
          {
            objectKind: "message",
            op: "insert",
            state: "delivered",
            lastErrorCode: null,
            targetPeerId: SLACK_PEER_ID,
          },
          {
            objectKind: "message",
            op: "insert",
            state: "skipped",
            lastErrorCode: "already_applied",
            targetPeerId: SLACK_PEER_ID,
          },
        ]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "posts an inline reply to a Slack message into that message's thread",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const ts = yield* postFromSlack({ as: "ada", text: "Is the pricing page live?" });

        yield* drainConnect;

        const [question] = yield* chatMessages;

        yield* sendChat({ text: "Going live at noon.", replyToMessageId: question?.id ?? "" });
        yield* drainConnect;

        const replies = botMessages(yield* emulator.thread(channelId, ts));

        expect(Array.map(replies, ({ text, threadTs }) => ({ text, threadTs }))).toEqual([
          { text: expect.stringContaining("Going live at noon."), threadTs: Option.some(ts) },
        ]);
        expect(botMessages(yield* emulator.history(channelId))).toEqual([]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "posts a pane reply into the thread of its conversation's first mirrored message",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const ts = yield* postFromSlack({ as: "ada", text: "Pricing page copy is ready." });

        yield* drainConnect;

        const [first] = yield* chatMessages;
        const postId = yield* fileIntoConversation([first?.id ?? ""]);

        yield* sendChat({ text: "Approved.", postId });
        yield* drainConnect;

        const replies = botMessages(yield* emulator.thread(channelId, ts));

        expect(Array.map(replies, ({ text }) => text)).toEqual([
          expect.stringContaining("Approved."),
        ]);
        expect(yield* deliveryStates).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              objectKind: "reply",
              state: "skipped",
              lastErrorCode: "chat_message",
            }),
            expect.objectContaining({ objectKind: "message", state: "delivered" }),
          ]),
        );
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "edits and deletes a Reintersect chat message on Slack",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const id = yield* sendChat({ text: "Draft copy" });

        yield* drainConnect;

        const [posted] = botMessages(yield* emulator.history(channelId));

        yield* updateMessage(id, { content: textDocument("Final copy") });
        yield* drainConnect;

        const edited = yield* emulator.message(channelId, posted?.ts ?? "");

        expect(Option.map(edited, ({ text }) => text)).toEqual(
          Option.some(expect.stringContaining("Final copy")),
        );

        yield* db.teamMessageBoardPostComment.delete({ where: { id } });
        yield* drainConnect;

        expect(yield* emulator.message(channelId, posted?.ts ?? "")).toEqual(Option.none());
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "moves a pane reply to the new conversation's thread when a person refiles it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const pricing = yield* postFromSlack({ as: "ada", text: "Pricing copy is ready." });
        const launch = yield* postFromSlack({ as: "grace", text: "Launch date is Friday." });

        yield* drainConnect;

        const [pricingMessage, launchMessage] = yield* chatMessages;
        const pricingPost = yield* fileIntoConversation([pricingMessage?.id ?? ""]);
        const launchPost = yield* fileIntoConversation([launchMessage?.id ?? ""]);
        const reply = yield* sendChat({ text: "Signed off.", postId: pricingPost });

        yield* drainConnect;

        const before = botMessages(yield* emulator.thread(channelId, pricing));

        yield* updateMessage(reply, { postId: launchPost });
        yield* drainConnect;

        const moved = botMessages(yield* emulator.thread(channelId, launch));
        const object = yield* db.connectObject.findUniqueOrThrow({
          where: { originPeerId_originRowId: { originPeerId: HOST_PEER_ID, originRowId: reply } },
          select: {
            replicas: { where: { peerId: SLACK_PEER_ID }, select: { chatAnchorId: true } },
          },
        });

        expect(Array.map(before, ({ text }) => text)).toEqual([
          expect.stringContaining("Signed off."),
        ]);
        expect(botMessages(yield* emulator.thread(channelId, pricing))).toEqual([]);
        expect(Array.map(moved, ({ text }) => text)).toEqual([
          expect.stringContaining("Signed off."),
        ]);
        expect(object.replicas).toEqual([{ chatAnchorId: launch }]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "shows a block in a chat message with its live summary and follows the block's changes",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
        const blockId = createId();
        const { commentId } = yield* chatInHost(
          documentNode([
            paragraphNode([textNode("Vote before Thursday.")]),
            connectBlockNode(app, blockId),
          ]),
        );

        yield* seedConnectBlock({
          app,
          id: blockId,
          teamId: HOST_TEAM_ID,
          postId: null,
          commentId,
          summary: "Ship web? Two of three voted.",
        });
        yield* drainConnect;

        const [posted] = botMessages(yield* emulator.history(channelId));
        const shown = JSON.stringify(posted?.blocks);

        yield* renderConnectBlock({ id: blockId, summary: "Ship web? Approved." });
        yield* drainConnect;

        const edited = yield* emulator.message(channelId, posted?.ts ?? "");

        expect(shown).toContain("Ship web? Two of three voted.");
        expect(shown).not.toContain(BLOCK_SUMMARY_AT_INSERT);
        expect(Option.map(edited, ({ blocks }) => JSON.stringify(blocks))).toEqual(
          Option.some(expect.stringContaining("Ship web? Approved.")),
        );
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});

describe("Connect 1:1 in a chat circle: what stays put on Slack", () => {
  it.live(
    "edits a pane reply in place after the machine moves the message it threads under",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const pricing = yield* postFromSlack({ as: "ada", text: "Pricing copy is ready." });

        yield* postFromSlack({ as: "grace", text: "Screenshots are in." });
        yield* drainConnect;

        const [first, second] = yield* chatMessages;
        const postId = yield* fileIntoConversation([first?.id ?? "", second?.id ?? ""]);
        const reply = yield* sendChat({ text: "Signed off.", postId });

        yield* drainConnect;

        const posted = yield* db.connectReplica.findFirstOrThrow({
          where: { peerId: SLACK_PEER_ID, object: { originRowId: reply } },
          select: { chatMessageId: true, chatAnchorId: true },
        });
        const ts = posted.chatMessageId ?? "";
        const threadRoot = posted.chatAnchorId ?? "";
        const anchorMessage = threadRoot === pricing ? first : second;

        yield* emulator.react({ as: "grace", channel: channelId, ts, name: "tada" });
        yield* fileIntoConversation([anchorMessage?.id ?? ""]);
        yield* updateMessage(reply, { content: textDocument("Signed off, ship it.") });
        yield* drainConnect;

        const after = yield* emulator.message(channelId, ts);

        expect(threadRoot).not.toBe(ts);
        expect(Option.map(after, ({ text, threadTs }) => ({ text, threadTs }))).toEqual(
          Option.some({
            text: expect.stringContaining("Signed off, ship it."),
            threadTs: Option.some(threadRoot),
          }),
        );
        expect(Option.map(after, ({ reactions }) => reactions)).toEqual(
          Option.some([{ name: "tada", users: [emulator.people.grace.id] }]),
        );
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "never posts a card for a conversation started from the chat",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const question = yield* sendChat({ text: "Who owns the launch email?" });

        yield* drainConnect;

        const postId = createId();

        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: HOST_TEAM_ID, messageId: question, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });
        yield* drainConnect;

        const [posted] = botMessages(yield* emulator.history(channelId));

        yield* sendChat({ text: "I do.", postId });
        yield* drainConnect;

        expect(Array.map(botMessages(yield* emulator.history(channelId)), ({ ts }) => ts)).toEqual([
          posted?.ts,
        ]);
        expect(
          Array.map(
            botMessages(yield* emulator.thread(channelId, posted?.ts ?? "")),
            ({ text }) => text,
          ),
        ).toEqual([expect.stringContaining("Who owns"), expect.stringContaining("I do.")]);
        expect(yield* deliveryStates).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              objectKind: "post",
              state: "skipped",
              lastErrorCode: "chat_conversation",
            }),
          ]),
        );
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "posts the card of a call started from the chat as its own channel message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const post = yield* db.teamMessageBoardPost.create({
          data: {
            id: "emulated-chat-call",
            title: textDocument(""),
            content: textDocument(""),
            teamId: HOST_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            fromChat: true,
          },
        });

        yield* db.call.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            teamId: HOST_TEAM_ID,
            postId: post.id,
            createdById: BRUNO_MEMBER_ID,
            status: "live",
            startedAt: new Date(),
            title: "Pricing sync",
            shareToken: "emulated-chat-call-share",
            roomName: "call_emulated_chat",
          },
        });
        yield* drainConnect;

        const cards = botMessages(yield* emulator.history(channelId));

        expect(Array.map(cards, ({ text, threadTs }) => ({ text, threadTs }))).toEqual([
          { text: expect.stringContaining("Pricing sync"), threadTs: Option.none() },
        ]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});

describe("Connect 1:1 leaves the burst rule in place outside chat circles", () => {
  it.live(
    "opens a conversation when circle chat is off",
    () =>
      Effect.gen(function* () {
        yield* connectEmulatedChannel;
        yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });
        yield* drainConnect;

        expect(yield* hostPosts).toHaveLength(1);
        expect(yield* chatMessages).toEqual([]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "opens a conversation in a posts-only circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* connectEmulatedChannel;
        yield* db.team.update({ where: { id: HOST_TEAM_ID }, data: { kind: "posts" } });
        yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });
        yield* drainConnect;

        expect(yield* hostPosts).toHaveLength(1);
        expect(yield* chatMessages).toEqual([]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "opens a conversation in a circle whose connection also holds a Discord forum",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* connectEmulatedChannel;
        yield* db.teamConnectionPeer.create({
          data: {
            connectionId: CONNECTION_ID,
            kind: "discord",
            role: "peer",
            status: "invited",
            chatChannelKind: "forum",
            displayName: "#launch-forum",
          },
        });
        yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });
        yield* drainConnect;

        expect(yield* hostPosts).toHaveLength(1);
        expect(yield* chatMessages).toEqual([]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});

describe("Connect 1:1 in a chat circle also shared with another workspace", () => {
  it.live(
    "mirrors a Slack message as a chat message, not a conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* connectEmulatedChannel;
        yield* db.teamConnectionPeer.create({
          data: {
            connectionId: CONNECTION_ID,
            kind: "reintersect",
            role: "peer",
            status: "invited",
            displayName: "Globex",
          },
        });
        yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });
        yield* drainConnect;

        expect(yield* hostPosts).toEqual([]);
        expect(yield* chatMessages).toHaveLength(1);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});

describe("STRUCTURING_SOURCES_ALLOWED and Slack-mirrored chat", () => {
  it.live(
    "keeps Slack messages out of placement once slack leaves the allowed sources",
    () =>
      Effect.gen(function* () {
        yield* connectEmulatedChannel;
        yield* postFromSlack({ as: "ada", text: "Can we ship the pricing page?" });
        yield* drainConnect;

        const [message] = yield* chatMessages;
        const load = (sources: HashSet.HashSet<MessageSource>) =>
          loadTargets({
            circle: circleScope({
              teamId: HOST_TEAM_ID,
              organizationId: REINTERSECT_ORG_ID,
              connected: true,
            }),
            requestKey: "kill-switch",
            pass: "place",
            targetIds: [],
            nowMs: Date.now(),
            sources,
          });
        const switchedOff = yield* structuringSettings.pipe(
          Effect.withConfigProvider(
            ConfigProvider.fromMap(new Map([["STRUCTURING_SOURCES_ALLOWED", "native,discord"]])),
          ),
        );
        const defaults = yield* structuringSettings.pipe(
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );
        const blocked = yield* load(switchedOff.sources);
        const allowed = yield* load(defaults.sources);

        expect(blocked.targets).toEqual([]);
        expect(Array.map(blocked.excluded, ({ message: row }) => [row.id, row.source])).toEqual([
          [message?.id, "slack"],
        ]);
        expect(Array.map(allowed.targets, ({ message: row }) => row.id)).toEqual([message?.id]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
