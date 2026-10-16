import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { SLACK_EMULATOR_CONNECT_APP, SlackEmulator } from "@reintersect/effect/test/slackEmulator";
import { actorIdentity } from "@reintersect/effect/utils";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, BRUNO_MEMBER_ID, runMutator } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedChatConnectLayer,
  HOST_TEAM_ID,
  INSTALLATION_ID,
} from "./fixtures";
import { inTransaction, startHostConversation } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const MESSAGE_STAND_IN = "A message that only shows in Reintersect.";

const DECISION = {
  title: "Ship the pricing page on Thursday",
  summary: "The copy is final and the screenshots are ready.",
};

const sendChat = Effect.fn("test.sendChat")(function* (text: string) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: HOST_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const fileIntoConversation = Effect.fn("test.fileIntoConversation")(function* (messageId: string) {
  const postId = createId();

  yield* ensureAgentActor;
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: HOST_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: "Pricing page" }],
      placements: [{ messageId, conversation: "new:N1" }],
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const setContent = (id: string, content: JSONContent) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.update({ where: { id }, data: { content } }),
  );

const decide = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostDecisionRun.create({
      data: { id: "emulated-decision-run", postId, status: "published" },
    });
    yield* db.teamMessageBoardPostDecision.create({
      data: {
        id: "emulated-decision",
        postId,
        sourceRunId: "emulated-decision-run",
        titleText: DECISION.title,
        summaryText: DECISION.summary,
        document: textDocument(DECISION.summary),
        resolvedById: BRUNO_MEMBER_ID,
        crossable: true,
      },
    });
    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { currentDecisionId: "emulated-decision" },
    });
  });

const botMessages = <Message extends { readonly user: string }>(messages: ReadonlyArray<Message>) =>
  Array.filter(messages, ({ user }) => user === BOT);

const quoting = (messageId: string, words: string) =>
  documentNode([
    {
      type: "quote",
      attrs: {
        source: { kind: "reply", id: messageId },
        anchor: { exact: "ships", prefix: "", suffix: "", start: 0 },
      },
      content: [paragraphNode([textNode("The page ships on Thursday.")])],
    },
    paragraphNode([textNode(words)]),
  ]);

describe("Connect 1:1 in a chat circle: what Slack cannot show", () => {
  it.live(
    "posts one line that links to the message, then follows its edit and delete",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const id = yield* sendChat("Draft copy");

        yield* setContent(id, documentNode([{ type: "horizontalRule" }]));
        yield* drainConnect;

        const [posted] = botMessages(yield* emulator.history(channelId));
        const ts = posted?.ts ?? "";

        yield* setContent(id, textDocument("Final copy"));
        yield* drainConnect;

        const edited = yield* emulator.message(channelId, ts);
        const rendered = JSON.stringify(Option.getOrNull(edited));

        yield* db.teamMessageBoardPostComment.delete({ where: { id } });
        yield* drainConnect;

        expect(posted?.text).toContain(MESSAGE_STAND_IN);
        expect(JSON.stringify(posted?.blocks)).toContain(
          `message=${id}&from=slack_card#chat-${id}`,
        );
        expect(JSON.stringify(posted)).not.toContain("(empty)");
        expect(Option.map(edited, ({ text }) => text)).toEqual(
          Option.some(expect.stringContaining("Final copy")),
        );
        expect(rendered).not.toContain("Some of this only renders in Reintersect");
        expect(rendered).not.toContain(MESSAGE_STAND_IN);
        expect(yield* emulator.message(channelId, ts)).toEqual(Option.none());
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "keeps the author and the link on a quote of a chat message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const author = yield* db.actor.findUniqueOrThrow({
          where: { id: BRUNO_MEMBER_ID },
          select: ACTOR_IDENTITY_SELECT,
        });
        const quoted = yield* sendChat("The page ships on Thursday.");

        yield* drainConnect;

        const [original] = botMessages(yield* emulator.history(channelId));
        const reply = yield* sendChat("Agreed.");

        yield* setContent(reply, quoting(quoted, "Agreed."));
        yield* drainConnect;

        const first = Array.findFirst(botMessages(yield* emulator.history(channelId)), ({ text }) =>
          text.includes("Agreed."),
        );
        const viewerLinked = JSON.stringify(Option.getOrNull(first));

        yield* db.connectChatInstallation.update({
          where: { id: INSTALLATION_ID },
          data: { externalWorkspaceDomain: "acme" },
        });
        yield* setContent(reply, quoting(quoted, "Agreed, shipping it."));
        yield* drainConnect;

        const second = yield* emulator.message(
          channelId,
          Option.getOrElse(
            Option.map(first, ({ ts }) => ts),
            () => "",
          ),
        );
        const slackLinked = JSON.stringify(Option.getOrNull(second));

        expect(viewerLinked).toContain(`Quoting *${actorIdentity(author).name}*`);
        expect(viewerLinked).toContain(`message=${quoted}&amp;from=slack_card#chat-${quoted}`);
        expect(viewerLinked).not.toContain("Quoting a reply");
        expect(slackLinked).toContain(`Quoting *${actorIdentity(author).name}*`);
        expect(slackLinked).toContain(
          `https://acme.slack.com/archives/${channelId}/p${(original?.ts ?? "").replace(".", "")}`,
        );
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});

const resolvedChatConversation = Effect.gen(function* () {
  const emulator = yield* SlackEmulator;

  const connected = yield* connectEmulatedChannel;
  const messageId = yield* sendChat("Can we ship on Thursday?");

  yield* drainConnect;

  const postId = yield* fileIntoConversation(messageId);

  yield* decide(postId);
  yield* drainConnect;

  const channel = botMessages(yield* emulator.history(connected.channelId));
  const anchorTs = channel[0]?.ts ?? "";
  const [anchor, ...replies] = yield* emulator.thread(connected.channelId, anchorTs);

  return { ...connected, messageId, postId, channel, anchor, anchorTs, replies };
});

const reactionsOn = (channelId: string, ts: string) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.map(emulator.message(channelId, ts), (message) =>
      Option.match(message, { onNone: () => [], onSome: ({ reactions }) => reactions }),
    ),
  );

const deleteConversation = (postId: string) =>
  Effect.flatMap(CircleTimelineWriter, (writer) =>
    inTransaction((tx) => writer.deleteConversation({ tx, postId })),
  );

describe("Connect 1:1 in a chat circle: a Decision on a conversation born in the chat", () => {
  it.live(
    "posts the card in the thread of its first mirrored message and checks that message",
    () =>
      Effect.gen(function* () {
        const { postId, channel, anchor, anchorTs, replies } = yield* resolvedChatConversation;

        expect(channel).toHaveLength(1);
        expect(anchor?.ts).toBe(anchorTs);
        expect(anchor?.reactions).toStrictEqual([{ name: "white_check_mark", users: [BOT] }]);
        expect(replies).toHaveLength(1);
        expect(replies[0]).toMatchObject({ user: BOT, threadTs: Option.some(anchorTs) });
        expect(JSON.stringify(replies[0]?.blocks)).toContain(DECISION.title);
        expect(JSON.stringify(replies[0]?.blocks)).toContain(`/c/${postId}#decision`);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "keeps the check when another reaction on that message is taken back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { channelId, messageId, anchorTs, brunoTeamMemberId } =
          yield* resolvedChatConversation;
        const rocket = yield* db.teamMessageBoardPostCommentReaction.create({
          data: { commentId: messageId, emoji: "🚀", createdByTeamMemberId: brunoTeamMemberId },
        });

        yield* drainConnect;

        const both = yield* reactionsOn(channelId, anchorTs);

        yield* db.teamMessageBoardPostCommentReaction.delete({ where: { id: rocket.id } });
        yield* drainConnect;

        expect(both).toHaveLength(2);
        expect(both).toEqual(
          expect.arrayContaining([
            { name: "white_check_mark", users: [BOT] },
            { name: "rocket", users: [BOT] },
          ]),
        );
        expect(yield* reactionsOn(channelId, anchorTs)).toStrictEqual([
          { name: "white_check_mark", users: [BOT] },
        ]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "removes the card with its anchor message when that message is deleted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId, messageId, anchorTs, replies } = yield* resolvedChatConversation;
        const cardTs = replies[0]?.ts ?? "";

        yield* db.teamMessageBoardPostComment.delete({ where: { id: messageId } });
        yield* drainConnect;

        expect(replies).toHaveLength(1);
        expect(yield* emulator.message(channelId, cardTs)).toEqual(Option.none());
        expect(yield* emulator.message(channelId, anchorTs)).toEqual(Option.none());
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "removes the card and takes the check back when the conversation is deleted",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { channelId, postId, anchorTs, replies } = yield* resolvedChatConversation;
        const cardTs = replies[0]?.ts ?? "";

        yield* deleteConversation(postId);
        yield* drainConnect;

        const kept = yield* emulator.message(channelId, anchorTs);

        expect(replies).toHaveLength(1);
        expect(yield* emulator.message(channelId, cardTs)).toEqual(Option.none());
        expect(Option.map(kept, ({ text }) => text)).toEqual(
          Option.some(expect.stringContaining("Can we ship on Thursday?")),
        );
        expect(Option.map(kept, ({ reactions }) => reactions)).toEqual(Option.some([]));
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "posts the card in the channel when no message is mirrored and removes it with the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { channelId } = yield* connectEmulatedChannel;
        const { postId } = yield* startHostConversation({
          title: "Pricing page",
          content: textDocument("Can we ship on Thursday?"),
        });

        yield* db.teamMessageBoardPost.update({ where: { id: postId }, data: { fromChat: true } });
        yield* drainConnect;
        yield* decide(postId);
        yield* drainConnect;

        const channel = botMessages(yield* emulator.history(channelId));

        yield* deleteConversation(postId);
        yield* drainConnect;

        expect(channel).toHaveLength(1);
        expect(channel[0]).toMatchObject({ threadTs: Option.none(), reactions: [] });
        expect(JSON.stringify(channel[0]?.blocks)).toContain(DECISION.title);
        expect(JSON.stringify(channel[0]?.blocks)).toContain(`/c/${postId}#decision`);
        expect(botMessages(yield* emulator.history(channelId))).toEqual([]);
      }).pipe(Effect.provide(EmulatedChatConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
