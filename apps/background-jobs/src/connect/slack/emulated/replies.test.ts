import { describe, expect, it } from "@effect/vitest";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import {
  deletedSlackTs,
  editedSlackTs,
  SLACK_EMULATOR_CONNECT_APP,
  SlackEmulator,
} from "@reintersect/effect/test/slackEmulator";
import { actorIdentity } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Clock, Effect, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedConnectLayer,
  ingestSlackEvent,
  postFromSlack,
  startSlackConversation,
} from "./fixtures";
import {
  deliveryStates,
  hostPosts,
  inTransaction,
  replyInHost,
  startHostConversation,
} from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const botReplies = (anchor: string) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.map(
      emulator.thread(emulator.channels.launch, anchor),
      Array.filter(({ user, ts }) => user === BOT && ts !== anchor),
    ),
  );

const brunoName = Effect.flatMap(PrismaService, (db) =>
  Effect.map(
    db.actor.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID }, select: ACTOR_IDENTITY_SELECT }),
    (actor) => actorIdentity(actor).name,
  ),
);

describe("Replies and edits between the emulator and the host circle", () => {
  it.live(
    "threads Reintersect replies under the Slack anchor and broadcasts only the first",
    () =>
      Effect.gen(function* () {
        const { anchor, postId } = yield* startSlackConversation;

        yield* replyInHost({ postId, text: "Yes, Thursday works." });
        yield* drainConnect;
        yield* replyInHost({ postId, text: "I will update the copy." });
        yield* drainConnect;

        const replies = yield* botReplies(anchor);
        const name = yield* brunoName;

        expect(Array.map(replies, ({ text }) => text)).toEqual([
          expect.stringContaining("Yes, Thursday works."),
          expect.stringContaining("I will update the copy."),
        ]);
        expect(replies[0]).toMatchObject({
          threadTs: Option.some(anchor),
          replyBroadcast: true,
          username: Option.some(expect.stringContaining(name)),
          unfurlLinks: Option.some(false),
        });
        expect(replies[1]).toMatchObject({ threadTs: Option.some(anchor), replyBroadcast: false });
        expect(JSON.stringify(replies[0]?.blocks)).toContain(`/c/${postId}`);
        expect(Array.map(yield* deliveryStates, ({ state }) => state)).toEqual([
          "delivered",
          "delivered",
          "delivered",
        ]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "applies a Slack edit and a Slack delete to the conversation",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { anchor } = yield* startSlackConversation;
        const channel = emulator.channels.launch;
        const reply = yield* postFromSlack({ as: "grace", text: "Looks good", threadTs: anchor });

        yield* drainConnect;

        const before = yield* hostPosts;

        yield* emulator.edit({
          as: "ada",
          channel,
          ts: anchor,
          text: "Ship the pricing page Friday",
        });
        yield* ingestSlackEvent({
          event: yield* emulator.lastEvent(editedSlackTs(anchor)),
          op: "update",
          objectKind: "post",
          sourceRowId: anchor,
          sourceRootId: anchor,
        });
        yield* emulator.remove({ as: "grace", channel, ts: reply });
        yield* ingestSlackEvent({
          event: yield* emulator.lastEvent(deletedSlackTs(reply)),
          op: "delete",
          objectKind: "reply",
          sourceRowId: reply,
          sourceRootId: anchor,
        });
        yield* drainConnect;

        const [after] = yield* hostPosts;

        expect(before[0]?.comments).toHaveLength(1);
        expect(JSON.stringify(after?.content)).toContain("Ship the pricing page Friday");
        expect(after?.comments).toEqual([]);
        expect(Array.map(yield* deliveryStates, ({ state }) => state)).toEqual([
          "delivered",
          "delivered",
          "delivered",
          "delivered",
        ]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "edits and then deletes the Slack copy of a Reintersect reply",
    () =>
      Effect.gen(function* () {
        const writer = yield* CircleTimelineWriter;

        const { anchor, postId } = yield* startSlackConversation;
        const { commentId } = yield* replyInHost({ postId, text: "Thursday at noon." });

        yield* drainConnect;

        const [posted] = yield* botReplies(anchor);
        const editedAt = new Date(yield* Clock.currentTimeMillis);

        yield* inTransaction((tx) =>
          writer.editReply({ tx, commentId, content: textDocument("Friday at noon."), editedAt }),
        );
        yield* drainConnect;

        const edited = yield* botReplies(anchor);

        yield* inTransaction((tx) => writer.deleteReply({ tx, commentId }));
        yield* drainConnect;

        expect(edited).toMatchObject([{ ts: posted?.ts, edited: true }]);
        expect(edited[0]?.text).toContain("Friday at noon.");
        expect(edited[0]?.text).not.toContain("Thursday at noon.");
        expect(yield* botReplies(anchor)).toEqual([]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "mirrors a Slack thread reply into a conversation that started in Reintersect",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        yield* connectEmulatedChannel;

        const { postId } = yield* startHostConversation({
          title: "Pricing page",
          content: textDocument("Who signs off the copy?"),
        });

        yield* drainConnect;

        const history = yield* emulator.history(emulator.channels.launch);
        const anchor = Option.getOrThrow(Array.findFirst(history, ({ user }) => user === BOT));

        yield* postFromSlack({ as: "grace", text: "I can sign it off.", threadTs: anchor.ts });
        yield* drainConnect;

        const [post] = yield* hostPosts;

        expect(anchor.username).toEqual(Option.some(expect.stringContaining(yield* brunoName)));
        expect(post?.id).toBe(postId);
        expect(post?.comments).toMatchObject([
          { author: { externalUserId: emulator.people.grace.id } },
        ]);
        expect(JSON.stringify(post?.comments[0]?.content)).toContain("I can sign it off.");
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "starts a new conversation for the next Slack message once Reintersect has replied",
    () =>
      Effect.gen(function* () {
        const { postId } = yield* startSlackConversation;

        yield* replyInHost({ postId, text: "On it." });
        yield* drainConnect;
        yield* postFromSlack({ as: "ada", text: "Separate question about the docs." });
        yield* drainConnect;

        const posts = yield* hostPosts;

        expect(posts).toHaveLength(2);
        expect(JSON.stringify(posts[1]?.content)).toContain("Separate question about the docs.");
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
