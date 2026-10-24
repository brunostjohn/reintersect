import type { JSONContent } from "@tiptap/core";
import type { CircleAgentOutcomeTurn } from "./turnOutcomeTypes";
import type { VisualReplyRoom } from "./visualReply";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { IntegrationBlockAssetStore } from "@reintersect/effect/services";
import { getIntegrationBlocks } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option, Ref } from "effect";
import { Audience } from "#ai/tools/audience";
import { IntegrationBlockUiLive } from "#apps/integrationBlockUi";
import { PrivateReplyRecipientUnavailableError, ReplyDelivery } from "#circleAgent/dmReach/index";
import { postAnswer } from "./answerDelivery";
import { CircleAgentWrites } from "./turnOutcomeTypes";
import { PrivateReplyUndeliveredError } from "./writeTypes";

const BRUNO = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const TURN: CircleAgentOutcomeTurn = {
  id: "turn_private_visual",
  agentReplyId: "agent_reply_private_visual",
  decisionRunId: "decision_run_private_visual",
  resultDecisionId: "decision_private_visual",
  runConversationId: "run_private_visual",
  chatConversationId: "chat_private_visual",
  sourceReplyId: null,
  threadRootId: null,
  postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
  trigger: "explicit",
};

const ROOM: VisualReplyRoom = {
  usableEmoji: [],
  roster: [],
  askerMemberId: BRUNO_MEMBER_ID,
  audience: Audience.Circle({
    circleId: ALL_HANDS_TEAM_ID,
    allowedCircleIds: [ALL_HANDS_TEAM_ID],
    sourcePostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    sourceReplyId: Option.none(),
  }),
  visuals: {
    organizationId: REINTERSECT_ORG_ID,
    circleId: ALL_HANDS_TEAM_ID,
    postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
    reader: BRUNO,
    creatorMemberId: Option.some(BRUNO_MEMBER_ID),
  },
};

const POINTER = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "I sent you what I found." }] }],
};

const PRIVATE = ReplyDelivery.Private({ outsideMemberIds: ["member_outside"] });

interface Delivered {
  readonly document: JSONContent;
  readonly message: string;
}

interface Recorded {
  readonly posted: ReadonlyArray<JSONContent>;
  readonly delivered: ReadonlyArray<Delivered>;
}

const factsAnswer = (summary: string) =>
  `Billing is erroring again.\n\n<Facts summary="${summary}"><Fact label="Service">billing-api</Fact><Fact label="Errors">312</Fact></Facts>`;

interface AnswerRunOptions {
  readonly delivery: ReplyDelivery;
  readonly undelivered?: boolean;
}

const answerWith = Effect.fn("test.answerDelivery.answer")(function* (
  summary: string,
  { delivery, undelivered = false }: AnswerRunOptions,
) {
  const db = yield* PrismaService;
  const recorded = yield* Ref.make<Recorded>({ posted: [], delivered: [] });

  const writes = Layer.succeed(CircleAgentWrites, {
    postReply: ({ content }) =>
      Ref.update(recorded, (state) => ({ ...state, posted: [...state.posted, content] })),
    startRun: () => Effect.die("unused"),
    startDecision: () => Effect.die("unused"),
    react: () => Effect.die("unused"),
    startChat: () => Effect.die("unused"),
    scheduleCall: () => Effect.die("unused"),
    fileRequest: () => Effect.succeed(Option.none()),
    replyDelivery: () => Effect.succeed(delivery),
    deliverPrivately: ({ document, message }) =>
      Ref.update(recorded, (state) => ({
        ...state,
        delivered: [...state.delivered, { document, message }],
      })).pipe(
        Effect.andThen(
          undelivered
            ? Effect.fail(
                new PrivateReplyRecipientUnavailableError({
                  memberId: BRUNO_MEMBER_ID,
                  message: "The member who asked is no longer active in this workspace.",
                }),
              )
            : Effect.succeed(POINTER),
        ),
      ),
  });
  const exit = yield* postAnswer({
    turn: TURN,
    member: BRUNO,
    circleId: ALL_HANDS_TEAM_ID,
    delivery: Effect.succeed(delivery),
    answer: factsAnswer(summary),
    footer: [],
    block: Option.none(),
    room: ROOM,
    timeZone: null,
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        writes,
        IntegrationBlockUiLive,
        Layer.succeed(IntegrationBlockAssetStore, { store: () => Effect.succeedNone }),
      ),
    ),
    Effect.exit,
  );
  const rows = yield* db.integrationBlock.count({ where: { summary } });

  return { exit, rows, ...(yield* Ref.get(recorded)) };
});

const DbLayer = createAllDbsLayer({ seed: true });

describe("postAnswer visual replies", () => {
  it.effect(
    "posts a public answer with its block inserted in the circle, as before",
    () =>
      Effect.gen(function* () {
        const summary = `Incident facts ${createId()}`;
        const run = yield* answerWith(summary, { delivery: ReplyDelivery.Public() });

        expect(Exit.isSuccess(run.exit)).toBe(true);
        expect(run.rows).toBe(1);
        expect(run.delivered).toEqual([]);
        expect(getIntegrationBlocks(...run.posted)).toHaveLength(1);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "delivers a private answer without inserting any block row in the circle",
    () =>
      Effect.gen(function* () {
        const summary = `Incident facts ${createId()}`;
        const run = yield* answerWith(summary, { delivery: PRIVATE });
        const [delivered] = run.delivered;

        expect(Exit.isSuccess(run.exit)).toBe(true);
        expect(run.rows).toBe(0);
        expect(getIntegrationBlocks(delivered?.document ?? {})).toEqual([]);
        expect(delivered?.message).toBe(
          [
            "Billing is erroring again.",
            "",
            summary,
            "",
            "| Service | Errors |",
            "| --- | --- |",
            "| billing-api | 312 |",
          ].join("\n"),
        );
        expect(delivered?.message).not.toMatch(/<AppBlock|<Reference|<Quote[ >]|<Facts/u);
        expect(run.posted).toEqual([POINTER]);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "inserts no block row when the private delivery fails",
    () =>
      Effect.gen(function* () {
        const summary = `Incident facts ${createId()}`;
        const run = yield* answerWith(summary, { delivery: PRIVATE, undelivered: true });

        expect(run.exit).toStrictEqual(
          Exit.fail(new PrivateReplyUndeliveredError({ turnId: TURN.id })),
        );
        expect(run.rows).toBe(0);
        expect(run.posted).toEqual([]);
      }).pipe(Effect.provide(DbLayer)),
    { timeout: 60_000 },
  );
});
