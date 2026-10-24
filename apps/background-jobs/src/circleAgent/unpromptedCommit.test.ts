import type { JSONContent } from "@tiptap/core";
import type { CircleAgentContext } from "./contextTypes";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type { CircleAgentUnpromptedTurnPayload } from "./unpromptedTypes";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { ALL_HANDS_TEAM_ID, FRENS_TEAM_ID } from "@reintersect/database/seedIds";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { documentNode, getMentionedPersonIds, textDocument } from "@reintersect/tiptap/isomorphic";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { Audience } from "#ai/tools/audience";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import {
  seedVoiceConversation,
  seedVoiceHint,
  seedVoiceMessage,
  seedVoiceProactive,
  VOICE_MESSAGE_ID,
  VOICE_POST_ID,
} from "#circleChat/voice/testFixtures";
import { connectBlockNode, seedConnectBlockApp } from "#connect/blocks/testFixtures";
import { CircleAgentHandoff, UnpromptedOriginMaterial } from "./contextTypes";
import { attachAgentBlocks } from "./integrationBlocks";
import { CircleAgentChoice } from "./outcomeTools";
import { CircleAgentScheduling } from "./scheduling";
import { commitUnpromptedChoice } from "./unpromptedFinish";
import { committed, UnpromptedAnchor } from "./unpromptedTypes";
import { CircleAgentUnpromptedWrites } from "./unpromptedWrites";

const TEST_TIMEOUT = { timeout: 60_000 };

const OTHER_POST_ID = "voice-post-other";

const THEO = { memberId: "member-theo", name: "Theo" };

const MIA = { memberId: "member-mia", name: "Mia" };

const SOURCE = "https://app.test/circles/frens/conversations/voice-post-other";

const TURN: UnpromptedClaimedTurn = {
  id: "cturnunprompted00000000001",
  status: "pending",
  plan: Option.none(),
  attempts: 0,
  createdAt: new Date(0),
  sourceKey: "circle-agent-proactive-detection-1",
  trigger: "proactive",
  messageId: "cmessageunprompted0000001",
  proactiveId: "cproactiveunprompted00001",
  plannedPostId: "cplannedpostunprompted001",
};

const contextFor = (origin: UnpromptedOriginMaterial): CircleAgentContext =>
  ({
    speaker: Option.none(),
    reader: { memberId: "reintersect", userId: "reintersect", orgId: REINTERSECT_ORG_ID },
    unprompted: Option.some({
      origin,
      citations: [SOURCE],
      mentionable: [THEO],
      anchorPostId: Option.some(VOICE_POST_ID),
      anchorMessageId: Option.some(VOICE_MESSAGE_ID),
    }),
    conversation: {
      postId: VOICE_POST_ID,
      title: "Digest windows",
      circle: {
        id: ALL_HANDS_TEAM_ID,
        name: "All Hands",
        slug: "all-hands",
        visibility: "public",
        external: false,
      },
    },
    audience: Audience.Circle({
      circleId: ALL_HANDS_TEAM_ID,
      allowedCircleIds: [ALL_HANDS_TEAM_ID, FRENS_TEAM_ID],
      sourcePostId: VOICE_POST_ID,
      sourceReplyId: Option.none(),
    }),
    emoji: { cap: 0, usable: [], legend: "" },
    roster: { members: [THEO, MIA], overflow: 0 },
    handoff: CircleAgentHandoff.None(),
  }) as unknown as CircleAgentContext;

const PROACTIVE_PAYLOAD: CircleAgentUnpromptedTurnPayload = {
  organizationId: REINTERSECT_ORG_ID,
  circleId: ALL_HANDS_TEAM_ID,
  sourceKey: "detection-1",
  anchor: UnpromptedAnchor.Thread({
    postId: VOICE_POST_ID,
    anchorMessageId: Option.some(VOICE_MESSAGE_ID),
  }),
  origin: {
    _tag: "Proactive",
    lane: "ambient",
    scene: "who_knows",
    detectionId: "detection-1",
    anchorMessageId: VOICE_MESSAGE_ID,
    connectionMemberId: null,
  },
  connectionMemberId: Option.none(),
};

type WriteCall =
  | { readonly method: "postProactive"; readonly args: Record<string, unknown> }
  | { readonly method: "postChatMessage"; readonly args: Record<string, unknown> }
  | { readonly method: "openSharedConversation"; readonly args: Record<string, unknown> };

const harnessFor = (posted: Option.Option<JSONContent>) =>
  Effect.gen(function* () {
    const writes = yield* Ref.make<ReadonlyArray<WriteCall>>([]);
    const followUps = yield* Ref.make<ReadonlyArray<unknown>>([]);
    const structuring = yield* Ref.make<ReadonlyArray<string>>([]);
    const captures = yield* Ref.make<ReadonlyArray<string>>([]);

    const write = (call: WriteCall) => Ref.update(writes, Array.append(call));
    const windowStep = (step: string) => () => Ref.update(structuring, Array.append(step));

    const layer = Layer.mergeAll(
      Layer.succeed(CircleAgentUnpromptedWrites, {
        postProactive: ({ args }) => write({ method: "postProactive", args }),
        postChatMessage: ({ args }) => write({ method: "postChatMessage", args }),
        openSharedConversation: ({ args }) => write({ method: "openSharedConversation", args }),
        postedContent: () => Effect.succeed(posted),
      }),
      Layer.succeed(CircleAgentScheduling, {
        scheduleReplyFollowUps: (options: unknown) =>
          Ref.update(followUps, Array.append<unknown>(options)),
      } as never),
      Layer.succeed(StructuringScheduling, {
        advancePlace: windowStep("place"),
        advanceBatch: windowStep("batch"),
        advanceSmalltalk: windowStep("smalltalk"),
      } as never),
      Layer.succeed(AnalyticsService, {
        forAgent: () => ({
          capture: (event: string) => Ref.update(captures, Array.append(event)),
        }),
      } as never),
      Layer.succeed(RedisClientService, {
        synchronizedMutex: () => ({ awaitLock: Effect.void }),
      } as never),
    );

    return {
      layer,
      writes: Ref.get(writes),
      followUps: Ref.get(followUps),
      structuring: Ref.get(structuring),
      captures: Ref.get(captures),
    };
  });

const harness = harnessFor(Option.none());

describe("commitUnpromptedChoice", () => {
  it.effect(
    "posts a chime-in through postProactive with the turn and the anchor message",
    () =>
      Effect.gen(function* () {
        const h = yield* harness;

        yield* seedVoiceConversation;

        const outcome = yield* commitUnpromptedChoice({
          turn: TURN,
          payload: PROACTIVE_PAYLOAD,
          context: contextFor(
            UnpromptedOriginMaterial.Reason({ brief: "Theo covered this on Tuesday." }),
          ),
          choice: CircleAgentChoice.Reply({
            message: `<Mention type="person" id="member-theo" /> covered this, see [the call](${SOURCE}).`,
          }),
        }).pipe(Effect.provide(h.layer));
        const [call] = yield* h.writes;

        expect(outcome).toStrictEqual(committed("answer"));
        expect(call?.method).toBe("postProactive");
        expect(call?.args).toMatchObject({
          teamId: ALL_HANDS_TEAM_ID,
          proactiveId: TURN.proactiveId,
          messageId: TURN.messageId,
          kind: "who_knows",
          postId: VOICE_POST_ID,
          anchorMessageId: VOICE_MESSAGE_ID,
          turnId: TURN.id,
          mentionedMemberIds: [THEO.memberId],
          citations: [SOURCE],
        });
        expect(yield* h.followUps).toStrictEqual([
          { commentId: TURN.messageId, repliesToId: null, mentionedMemberIds: [THEO.memberId] },
        ]);
        expect(yield* h.captures).toContain("circle_chat_proactive_posted");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "ends quietly when the conversation's voice is held",
    () =>
      Effect.gen(function* () {
        const h = yield* harness;

        yield* seedVoiceConversation;
        yield* seedVoiceProactive({
          id: "proactive-earlier",
          postId: VOICE_POST_ID,
          createdAt: new Date(0),
        });

        const outcome = yield* commitUnpromptedChoice({
          turn: TURN,
          payload: PROACTIVE_PAYLOAD,
          context: contextFor(UnpromptedOriginMaterial.Reason({ brief: "Theo knows." })),
          choice: CircleAgentChoice.Reply({ message: `Theo knows, see [the call](${SOURCE}).` }),
        }).pipe(Effect.provide(h.layer));

        expect(outcome).toStrictEqual(committed("quiet"));
        expect(yield* h.writes).toStrictEqual([]);
        expect(yield* h.followUps).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "posts a routine as a new chat message and advances structuring for it",
    () =>
      Effect.gen(function* () {
        const h = yield* harness;

        const outcome = yield* commitUnpromptedChoice({
          turn: { ...TURN, trigger: "routine" },
          payload: {
            ...PROACTIVE_PAYLOAD,
            anchor: UnpromptedAnchor.NewMessage({ teamId: ALL_HANDS_TEAM_ID }),
            origin: { _tag: "Routine", routineId: "routine-1", plannedAt: 0 },
          },
          context: contextFor(
            UnpromptedOriginMaterial.Routine({
              title: "Monday digest",
              instruction: "Summarise last week.",
              plannedAt: new Date(0),
            }),
          ),
          choice: CircleAgentChoice.Reply({ message: "Last week the team shipped the export." }),
        }).pipe(Effect.provide(h.layer));
        const [call] = yield* h.writes;

        expect(outcome).toStrictEqual(committed("answer"));
        expect(call?.method).toBe("postChatMessage");
        expect(call?.args).toMatchObject({
          teamId: ALL_HANDS_TEAM_ID,
          messageId: TURN.messageId,
          turnId: TURN.id,
        });
        expect(yield* h.structuring).toStrictEqual(["place", "batch", "smalltalk"]);
        expect(yield* h.followUps).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "ends quiet with budget when the circle's spacing ran out between detection and commit",
    () =>
      Effect.gen(function* () {
        const h = yield* harness;

        yield* seedVoiceConversation;
        yield* seedVoiceProactive({ id: "proactive-elsewhere", createdAt: new Date(0) });

        const outcome = yield* commitUnpromptedChoice({
          turn: TURN,
          payload: PROACTIVE_PAYLOAD,
          context: contextFor(UnpromptedOriginMaterial.Reason({ brief: "Theo knows." })),
          choice: CircleAgentChoice.Reply({ message: `Theo knows, see [the call](${SOURCE}).` }),
        }).pipe(Effect.provide(h.layer));

        expect(outcome).toStrictEqual(committed("quiet", Option.some("budget")));
        expect(yield* h.writes).toStrictEqual([]);
        expect(yield* h.followUps).toStrictEqual([]);
        expect(yield* h.captures).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "runs the follow-ups again for a chime-in a crashed attempt already posted",
    () =>
      Effect.gen(function* () {
        const posted = textDocument("Theo covered this on Tuesday's call.");
        const h = yield* harnessFor(Option.some(posted));

        yield* seedVoiceConversation;

        const outcome = yield* commitUnpromptedChoice({
          turn: TURN,
          payload: PROACTIVE_PAYLOAD,
          context: contextFor(UnpromptedOriginMaterial.Reason({ brief: "Theo knows." })),
          choice: CircleAgentChoice.Reply({ message: "A different draft this time." }),
        }).pipe(Effect.provide(h.layer));

        expect(outcome).toStrictEqual(committed("answer"));
        expect(yield* h.writes).toStrictEqual([]);
        expect(yield* h.followUps).toStrictEqual([
          {
            commentId: TURN.messageId,
            repliesToId: null,
            mentionedMemberIds: getMentionedPersonIds(posted),
          },
        ]);
        expect(yield* h.captures).toContain("circle_chat_proactive_posted");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "advances structuring again for a routine message a crashed attempt already posted",
    () =>
      Effect.gen(function* () {
        const h = yield* harnessFor(Option.some(textDocument("Last week the team shipped.")));

        const outcome = yield* commitUnpromptedChoice({
          turn: { ...TURN, trigger: "routine" },
          payload: {
            ...PROACTIVE_PAYLOAD,
            anchor: UnpromptedAnchor.NewMessage({ teamId: ALL_HANDS_TEAM_ID }),
            origin: { _tag: "Routine", routineId: "routine-1", plannedAt: 0 },
          },
          context: contextFor(
            UnpromptedOriginMaterial.Routine({
              title: "Monday digest",
              instruction: "Summarise last week.",
              plannedAt: new Date(0),
            }),
          ),
          choice: CircleAgentChoice.Reply({ message: "Last week the team shipped." }),
        }).pipe(Effect.provide(h.layer));

        expect(outcome).toStrictEqual(committed("answer"));
        expect(yield* h.writes).toStrictEqual([]);
        expect(yield* h.structuring).toStrictEqual(["place", "batch", "smalltalk"]);
        expect(yield* h.followUps).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "opens the shared conversation with mentions limited to the drivers",
    () =>
      Effect.gen(function* () {
        const h = yield* harness;
        const home = {
          postId: VOICE_POST_ID,
          title: "Digest windows",
          circleName: "All Hands",
          permalink: "https://app.test/circles/all-hands/conversations/voice-post",
          brief: Option.none(),
        };
        const other = { ...home, postId: OTHER_POST_ID, circleName: "Frens", permalink: SOURCE };

        const outcome = yield* commitUnpromptedChoice({
          turn: { ...TURN, trigger: "overlap" },
          payload: {
            ...PROACTIVE_PAYLOAD,
            anchor: UnpromptedAnchor.Overlap({
              homeTeamId: ALL_HANDS_TEAM_ID,
              homePostId: VOICE_POST_ID,
              otherTeamId: FRENS_TEAM_ID,
              otherPostId: OTHER_POST_ID,
            }),
            origin: {
              _tag: "Overlap",
              detectionId: "detection-overlap",
              homePostId: VOICE_POST_ID,
              otherPostId: OTHER_POST_ID,
            },
          },
          context: contextFor(
            UnpromptedOriginMaterial.Overlap({ brief: "Both sides are on digests.", home, other }),
          ),
          choice: CircleAgentChoice.OpenSharedConversation({
            title: "Digest windows",
            opener: `Both circles are working on digests, see [Frens](${SOURCE}). <Mention type="person" id="member-theo" /> and <Mention type="person" id="member-mia" /> should look.`,
          }),
        }).pipe(Effect.provide(h.layer));
        const [call] = yield* h.writes;

        expect(outcome).toStrictEqual(committed("answer"));
        expect(call?.method).toBe("openSharedConversation");
        expect(call?.args).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          homeTeamId: ALL_HANDS_TEAM_ID,
          homePostId: VOICE_POST_ID,
          otherTeamId: FRENS_TEAM_ID,
          otherPostId: OTHER_POST_ID,
          plannedPostId: TURN.plannedPostId,
          title: "Digest windows",
          mentionedMemberIds: [THEO.memberId],
          turnId: TURN.id,
          detectionId: "detection-overlap",
        });
        expect(getMentionedPersonIds(call?.args.opener as never)).toStrictEqual([THEO.memberId]);
        expect(JSON.stringify(call?.args.pointerOther)).toContain("All Hands");
        expect(yield* h.followUps).toStrictEqual([
          {
            commentId: sharedConversationIds(TURN.plannedPostId).openerMessageId,
            repliesToId: null,
            mentionedMemberIds: [THEO.memberId],
          },
        ]);
        expect(yield* h.captures).toEqual(
          expect.arrayContaining([
            "circle_chat_conversation_started",
            "circle_chat_proactive_posted",
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

const hintStatus = Effect.fn("test.hintStatus")(function* (hintId: string) {
  const db = yield* PrismaService;

  const row = yield* db.postReplyHint.findUniqueOrThrow({
    where: { id: hintId },
    select: { status: true },
  });

  return row.status;
});

const commitChimeIn = commitUnpromptedChoice({
  turn: TURN,
  payload: PROACTIVE_PAYLOAD,
  context: contextFor(UnpromptedOriginMaterial.Reason({ brief: "Theo covered this on Tuesday." })),
  choice: CircleAgentChoice.Reply({ message: `Theo covered this, see [the call](${SOURCE}).` }),
});

describe("commitUnpromptedChoice beside a reply hint", () => {
  it.effect(
    "posts the agent's note under a message whose hint already answered, since the agent saw it",
    () =>
      Effect.gen(function* () {
        const h = yield* harness;

        yield* seedVoiceConversation;

        const hint = yield* seedVoiceHint({
          replyId: VOICE_MESSAGE_ID,
          postId: VOICE_POST_ID,
          status: "answered",
        });
        const outcome = yield* commitChimeIn.pipe(Effect.provide(h.layer));

        expect(outcome).toStrictEqual(committed("answer"));
        expect(Array.map(yield* h.writes, ({ method }) => method)).toStrictEqual(["postProactive"]);
        expect(yield* hintStatus(hint.id)).toBe("answered");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "still ends quietly when another note took the conversation, hint or not",
    () =>
      Effect.gen(function* () {
        const h = yield* harness;

        yield* seedVoiceConversation;
        yield* seedVoiceMessage({ id: "voice-message-other", postId: VOICE_POST_ID });
        yield* seedVoiceHint({
          replyId: "voice-message-other",
          postId: VOICE_POST_ID,
          status: "answered",
        });
        yield* seedVoiceProactive({
          id: "proactive-earlier",
          postId: VOICE_POST_ID,
          createdAt: new Date(0),
        });

        const outcome = yield* commitChimeIn.pipe(Effect.provide(h.layer));

        expect(outcome).toStrictEqual(committed("quiet"));
        expect(yield* h.writes).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

const seedBlock = Effect.fn("test.seedBlock")(function* (createdByMemberId: string | null) {
  const db = yield* PrismaService;

  const app = yield* seedConnectBlockApp(REINTERSECT_ORG_ID);
  const blockId = createId();

  yield* db.app.update({ where: { id: app.appId }, data: { system: true } });
  yield* db.integrationBlock.create({
    data: {
      id: blockId,
      appId: app.appId,
      installId: app.installId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      blockType: "go-no-go",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Ship web?" }, content: [] },
      treeText: "Ship web?",
      summary: "Ship web?",
      createdByMemberId,
      insertSource: "Agent",
    },
  });

  return { app, blockId };
});

describe("attachAgentBlocks", () => {
  it.effect(
    "attaches a creator-less system block to the unprompted message",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedVoiceConversation;

        const { app, blockId } = yield* seedBlock(null);
        const attached = yield* attachAgentBlocks({
          content: documentNode([connectBlockNode(app, blockId)]),
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          postId: Option.some(VOICE_POST_ID),
          messageId: VOICE_MESSAGE_ID,
        });
        const row = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: blockId },
          select: { postId: true, commentId: true },
        });

        expect(attached).toBe(1);
        expect(row).toStrictEqual({ postId: VOICE_POST_ID, commentId: VOICE_MESSAGE_ID });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a block that a member created for their own reply",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;

        const { app, blockId } = yield* seedBlock(BRUNO_MEMBER_ID);
        const attached = yield* attachAgentBlocks({
          content: documentNode([connectBlockNode(app, blockId)]),
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          postId: Option.none(),
          messageId: VOICE_MESSAGE_ID,
        });

        expect(attached).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
