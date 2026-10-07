import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SLACK_EMULATOR_CONNECT_APP,
  SlackEmulator,
  slackReaction,
} from "@reintersect/effect/test/slackEmulator";
import { FABIA_MEMBER_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import {
  drainConnect,
  EMULATED_FLOW_TIMEOUT,
  EmulatedConnectLayer,
  HOST_TEAM_ID,
  ingestSlackEvent,
  SLACK_PEER_ID,
  startSlackConversation,
} from "./fixtures";
import { hostPosts, replyInHost } from "./host";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const anchorReactions = (anchor: string) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.map(emulator.message(emulator.channels.launch, anchor), (message) =>
      Option.match(message, { onNone: () => [], onSome: ({ reactions }) => reactions }),
    ),
  );

interface SlackReactionOptions {
  readonly anchor: string;
  readonly type: "reaction_added" | "reaction_removed";
  readonly name: string;
}

const ingestReaction = ({ anchor, type, name }: SlackReactionOptions) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.flatMap(emulator.lastEvent(slackReaction(type, name)), (event) =>
      ingestSlackEvent({
        event,
        op: "update",
        objectKind: "post",
        sourceRowId: anchor,
        sourceRootId: anchor,
      }),
    ),
  );

describe("Reactions between the emulator and the host circle", () => {
  it.live(
    "mirrors a Slack reaction onto the conversation and takes it back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { anchor } = yield* startSlackConversation;
        const channel = emulator.channels.launch;

        yield* emulator.react({ as: "grace", channel, ts: anchor, name: "tada" });
        yield* ingestReaction({ anchor, type: "reaction_added", name: "tada" });
        yield* drainConnect;

        const [reacted] = yield* hostPosts;
        const grace = yield* db.actor.findFirstOrThrow({
          where: { externalUserId: emulator.people.grace.id },
        });

        yield* emulator.unreact({ as: "grace", channel, ts: anchor, name: "tada" });
        yield* ingestReaction({ anchor, type: "reaction_removed", name: "tada" });
        yield* drainConnect;

        const [unreacted] = yield* hostPosts;

        expect(reacted?.reactions).toStrictEqual([
          { emoji: "🎉", actorId: grace.id, createdByTeamMemberId: null },
        ]);
        expect(unreacted?.reactions).toEqual([]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "keeps one bot reaction while anyone in Reintersect still reacts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { anchor, postId, brunoTeamMemberId } = yield* startSlackConversation;
        const fabia = yield* db.teamMember.create({
          data: { teamId: HOST_TEAM_ID, memberId: FABIA_MEMBER_ID, role: "member" },
        });
        const fromBruno = yield* db.teamMessageBoardPostReaction.create({
          data: { postId, emoji: "🚀", createdByTeamMemberId: brunoTeamMemberId },
        });
        const fromFabia = yield* db.teamMessageBoardPostReaction.create({
          data: { postId, emoji: "🚀", createdByTeamMemberId: fabia.id },
        });

        yield* drainConnect;

        const both = yield* anchorReactions(anchor);

        yield* db.teamMessageBoardPostReaction.delete({ where: { id: fromBruno.id } });
        yield* drainConnect;

        const one = yield* anchorReactions(anchor);

        yield* db.teamMessageBoardPostReaction.delete({ where: { id: fromFabia.id } });
        yield* drainConnect;

        expect(both).toStrictEqual([
          { name: "eyes", users: [BOT] },
          { name: "rocket", users: [BOT] },
        ]);
        expect(one).toStrictEqual(both);
        expect(yield* anchorReactions(anchor)).toStrictEqual([{ name: "eyes", users: [BOT] }]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );

  it.live(
    "mirrors a Slack reaction on a Reintersect reply onto that reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const emulator = yield* SlackEmulator;

        const { postId } = yield* startSlackConversation;
        const { commentId } = yield* replyInHost({ postId, text: "Thursday works." });

        yield* drainConnect;

        const mirrored = yield* db.connectReplica.findFirstOrThrow({
          where: { peerId: SLACK_PEER_ID, object: { originRowId: commentId } },
        });
        const ts = Option.getOrThrow(Option.fromNullable(mirrored.chatMessageId));

        yield* emulator.react({ as: "grace", channel: emulator.channels.launch, ts, name: "+1" });
        yield* ingestReaction({ anchor: ts, type: "reaction_added", name: "+1" });
        yield* drainConnect;

        const grace = yield* db.actor.findFirstOrThrow({
          where: { externalUserId: emulator.people.grace.id },
        });

        expect(
          yield* db.teamMessageBoardPostCommentReaction.findMany({
            where: { commentId },
            select: { emoji: true, actorId: true },
          }),
        ).toStrictEqual([{ emoji: "👍", actorId: grace.id }]);
      }).pipe(Effect.provide(EmulatedConnectLayer)),
    EMULATED_FLOW_TIMEOUT,
  );
});
