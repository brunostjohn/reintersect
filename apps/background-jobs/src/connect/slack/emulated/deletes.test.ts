import { describe, expect, it } from "@effect/vitest";
import {
  deletedSlackTs,
  SLACK_EMULATOR_CONNECT_APP,
  SlackEmulator,
} from "@reintersect/effect/test/slackEmulator";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option } from "effect";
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
import { hostPosts, inTransaction, replyInHost, startHostConversation } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

describe("Deleted conversations between the emulator and the host circle", () => {
  it.live(
    "keeps a Reintersect reply when Slack deletes the message that started the conversation",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { anchor, postId } = yield* startSlackConversation;

        yield* replyInHost({ postId, text: "We will keep the notes." });
        yield* drainConnect;
        yield* emulator.remove({ as: "ada", channel: emulator.channels.launch, ts: anchor });
        yield* ingestSlackEvent({
          event: yield* emulator.lastEvent(deletedSlackTs(anchor)),
          op: "delete",
          objectKind: "post",
          sourceRowId: anchor,
          sourceRootId: anchor,
        });
        yield* drainConnect;

        const [post] = yield* hostPosts;

        expect(post?.id).toBe(postId);
        expect(JSON.stringify(post?.content)).not.toContain("Can we ship the pricing page?");
        expect(Array.map(post?.comments ?? [], ({ content }) => JSON.stringify(content))).toEqual([
          expect.stringContaining("We will keep the notes."),
        ]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "removes a deleted Reintersect conversation from Slack and leaves Slack's own replies",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;
        const writer = yield* CircleTimelineWriter;

        yield* connectEmulatedChannel;

        const channel = emulator.channels.launch;
        const { postId } = yield* startHostConversation({
          title: "Pricing page",
          content: textDocument("Draft pricing copy"),
        });

        yield* drainConnect;

        const anchor = Option.getOrThrow(
          Array.findFirst(yield* emulator.history(channel), ({ user }) => user === BOT),
        ).ts;
        const fromGrace = yield* postFromSlack({
          as: "grace",
          text: "Typo in line 2",
          threadTs: anchor,
        });

        yield* drainConnect;
        yield* replyInHost({ postId, text: "Fixed, thanks." });
        yield* drainConnect;

        const [mirroredReply] = Array.filter(
          yield* emulator.thread(channel, anchor),
          ({ user, ts }) => user === BOT && ts !== anchor,
        );

        yield* inTransaction((tx) => writer.deleteConversation({ tx, postId }));
        yield* drainConnect;

        expect(mirroredReply?.text).toContain("Fixed, thanks.");
        expect(yield* emulator.message(channel, anchor)).toStrictEqual(Option.none());
        expect(yield* emulator.message(channel, mirroredReply?.ts ?? "")).toStrictEqual(
          Option.none(),
        );
        expect(Option.isSome(yield* emulator.message(channel, fromGrace))).toBe(true);
        expect(yield* hostPosts).toEqual([]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
