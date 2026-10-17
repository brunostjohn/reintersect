import type { CircleAgentActionRecord } from "#circleAgent/turnTypes";
import type { DmAgentContext } from "./context.ts";
import type { DmAgentPlan } from "./plan.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Effect, Layer, Option, Order } from "effect";
import { FAILED_REPLY, OUT_OF_TIME_LINE } from "#circleAgent/copy";
import { pairFromMembers } from "#dmExtras/pair";
import { dmPlanServices } from "#testFixtures/dmAgentPlan";
import { carryOutDmPlan, unplannedDmReply } from "./carryOut.ts";

const CONTEXT = {
  pair: pairFromMembers("mem_ana", "mem_kai", "org_1"),
  mentioner: { memberId: "mem_ana", userId: "usr_ana", name: "Ana", timeZone: null },
  partner: { memberId: "mem_kai", userId: "usr_kai", name: "Kai", timeZone: null },
  subject: { memberId: "mem_ana", orgId: "org_1", userId: "usr_ana" },
  room: {
    usableEmoji: [],
    roster: [
      { memberId: "mem_ana", name: "Ana" },
      { memberId: "mem_kai", name: "Kai" },
    ],
    askerMemberId: "",
  },
} as unknown as DmAgentContext;

const TURN = {
  id: "turn-1",
  agentMessageId: "answer-1",
  runConversationId: "run-1",
  sourceMessageId: "message-1",
};

const action = (overrides: Partial<CircleAgentActionRecord>): CircleAgentActionRecord => ({
  id: "action-1",
  kind: "connection",
  effect: "write",
  toolkit: Option.some("linear"),
  toolName: "COMPOSIO_MULTI_EXECUTE_TOOL",
  status: "succeeded",
  targetUrl: Option.some("https://linear.app/acme/issue/ENG-1"),
  targetRef: Option.some("ENG-1"),
  failureCategory: Option.none(),
  createdAt: new Date("2026-10-12T09:00:00.000Z"),
  completedAt: Option.some(new Date("2026-10-12T09:00:02.000Z")),
  ...overrides,
});

const memoryStore = Layer.mergeAll(
  Layer.succeed(PrismaService, {
    agentMemory: {
      findFirst: () => Effect.succeed({ text: "The launch review is on Thursdays." }),
    },
  } as never),
  Layer.succeed(ServerZero, {} as never),
  PosthogTestLayer,
  dmPlanServices(),
);

const carryOut = (plan: DmAgentPlan, actions: ReadonlyArray<CircleAgentActionRecord> = []) =>
  carryOutDmPlan({ plan, turn: TURN, context: CONTEXT, actions }).pipe(Effect.provide(memoryStore));

const textOf = (content: Option.Option<unknown>) => JSON.stringify(Option.getOrNull(content));

describe("carryOutDmPlan", () => {
  it.effect("posts the answer the model chose", () =>
    Effect.gen(function* () {
      const answer = yield* carryOut({ kind: "answer", message: "The venue is the riverside." });

      expect(answer.outcome).toBe("answer");
      expect(textOf(answer.content)).toContain("The venue is the riverside.");
    }),
  );

  it.effect("mentions either of the two people and nobody else", () =>
    Effect.gen(function* () {
      const answer = yield* carryOut({
        kind: "answer",
        message:
          '<Mention type="person" id="mem_kai" /> and <Mention type="person" id="mem_ana" /> agreed, and <Mention type="person" id="mem_zed" label="Zed" /> was told.',
      });

      expect(
        Option.map(answer.content, (content) =>
          Array.sort(getMentionedPersonIds(content), Order.string),
        ),
      ).toStrictEqual(Option.some(["mem_ana", "mem_kai"]));
      expect(textOf(answer.content)).toContain("Zed");
      expect(textOf(answer.content)).not.toContain("mem_zed");
    }),
  );

  it.effect("posts a plain notice as it is written", () =>
    Effect.gen(function* () {
      const notice = yield* carryOut({
        kind: "notice",
        text: "I can't hand this to Codex from a direct message.",
      });

      expect(notice.outcome).toBe("answer");
      expect(textOf(notice.content)).toContain("I can't hand this to Codex from a direct message.");
    }),
  );

  it.effect("adds what changed in the turn under the answer", () =>
    Effect.gen(function* () {
      const answer = yield* carryOut({ kind: "answer", message: "Filed it." }, [
        action({}),
        action({
          id: "action-2",
          kind: "remember",
          toolkit: Option.none(),
          toolName: "Remember",
          targetUrl: Option.none(),
          targetRef: Option.some("memory-1"),
        }),
        action({ id: "action-3", effect: "read" }),
      ]);
      const text = textOf(answer.content);

      expect(text).toContain("Filed it.");
      expect(text).toContain("ENG-1");
      expect(text).toContain("Remembered for the two of you:");
      expect(text).toContain("The launch review is on Thursdays.");
    }),
  );
});

describe("unplannedDmReply", () => {
  const unplanned = (actions: ReadonlyArray<CircleAgentActionRecord>) =>
    unplannedDmReply({ context: CONTEXT, actions }).pipe(Effect.provide(memoryStore));

  it.effect("says it could not answer when nothing changed", () =>
    Effect.gen(function* () {
      const failed = yield* unplanned([action({ effect: "read" })]);

      expect(failed.outcome).toBe("failed");
      expect(textOf(failed.content)).toContain(FAILED_REPLY);
    }),
  );

  it.effect("reports every change made before the turn was cut short", () =>
    Effect.gen(function* () {
      const report = yield* unplanned([
        action({}),
        action({
          id: "action-3",
          kind: "forget",
          toolkit: Option.none(),
          toolName: "Forget",
          status: "failed",
          targetUrl: Option.none(),
          targetRef: Option.none(),
        }),
      ]);
      const text = textOf(report.content);

      expect(report.outcome).toBe("report");
      expect(text).toContain(OUT_OF_TIME_LINE);
      expect(text).toContain("ENG-1");
      expect(text).toContain("Couldn't find anything matching that to forget.");
    }),
  );
});
