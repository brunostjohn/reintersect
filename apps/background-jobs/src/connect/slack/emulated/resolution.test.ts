import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SLACK_EMULATOR_CONNECT_APP, SlackEmulator } from "@reintersect/effect/test/slackEmulator";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import {
  connectEmulatedChannel,
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedConnectLayer,
} from "./fixtures";
import { startHostConversation } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const DECISION = {
  title: "Ship the pricing page on Thursday",
  summary: "The copy is final and the screenshots are ready.",
};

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

const reopen = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { currentDecisionId: null, latestDecisionRunId: null },
      select: { id: true },
    }),
  );

const mirroredConversation = Effect.gen(function* () {
  const emulator = yield* SlackEmulator;

  yield* connectEmulatedChannel;

  const { postId } = yield* startHostConversation({
    title: "Pricing page",
    content: textDocument("Can we ship on Thursday?"),
  });

  yield* drainConnect;

  const history = yield* emulator.history(emulator.channels.launch);
  const anchor = Option.getOrThrow(Array.findFirst(history, ({ user }) => user === BOT));

  return { postId, anchor: anchor.ts };
});

const threadState = (anchor: string) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.map(emulator.thread(emulator.channels.launch, anchor), (thread) => ({
      reactions: Option.match(Array.head(thread), {
        onNone: () => [],
        onSome: ({ reactions }) => reactions,
      }),
      replies: Array.filter(thread, ({ ts }) => ts !== anchor),
    })),
  );

describe("Resolutions from the host circle into the emulator", () => {
  it.live(
    "posts one resolution reply with a check mark, then edits it when reopened",
    () =>
      Effect.gen(function* () {
        const emulator = yield* SlackEmulator;

        const { postId, anchor } = yield* mirroredConversation;

        yield* decide(postId);
        yield* drainConnect;

        const resolved = yield* threadState(anchor);
        const channelMessages = Array.filter(
          yield* emulator.history(emulator.channels.launch),
          ({ user }) => user === BOT,
        );

        yield* reopen(postId);
        yield* drainConnect;

        const reopened = yield* threadState(anchor);
        const [resolution] = resolved.replies;

        expect(resolved.reactions).toStrictEqual([{ name: "white_check_mark", users: [BOT] }]);
        expect(resolved.replies).toHaveLength(1);
        expect(resolution).toMatchObject({
          user: BOT,
          threadTs: Option.some(anchor),
          replyBroadcast: false,
        });
        expect(Array.map(channelMessages, ({ ts }) => ts)).toEqual([anchor]);
        expect(JSON.stringify(resolution?.blocks)).toContain(DECISION.title);
        expect(JSON.stringify(resolution?.blocks)).toContain("#decision");
        expect(reopened.reactions).toStrictEqual([]);
        expect(reopened.replies).toMatchObject([{ ts: resolution?.ts, edited: true }]);
        expect(JSON.stringify(reopened.replies[0]?.blocks)).not.toContain(DECISION.title);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
