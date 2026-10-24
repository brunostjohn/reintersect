import type { CircleAgentCircle } from "./contextTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Array, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { ReplyFooterEntry } from "./replyTypes";
import { hasRecordedChange, loadTurnReport, MEMORY_TEXT_TIMEOUT } from "./turnReport";

const ORGANIZATION_ID = "org_1";

const member = {
  memberId: "member_1",
  userId: "user_1",
  orgId: ORGANIZATION_ID,
  name: "Maya",
  timeZone: "Europe/Dublin",
};
const circle: CircleAgentCircle = {
  id: "circle_1",
  name: "Billing",
  slug: "billing",
  visibility: "public",
  external: false,
};
const replyMember = { id: "member_1", name: "Maya" };
const replyCircle = { id: "circle_1", name: "Billing" };

const storedMemories = [
  {
    id: "memory_circle",
    organizationId: ORGANIZATION_ID,
    scopeKey: "circle:circle_1",
    text: "Ship on Friday",
  },
  {
    id: "memory_other",
    organizationId: ORGANIZATION_ID,
    scopeKey: "circle:circle_2",
    text: "Private plan",
  },
  {
    id: "memory_workspace",
    organizationId: ORGANIZATION_ID,
    scopeKey: `workspace:${ORGANIZATION_ID}`,
    text: "Workspace fact",
  },
];

interface FindFirstArgs {
  readonly where: {
    readonly id: string;
    readonly organizationId: string;
    readonly scopeKey: string;
  };
}

const prismaWith = (findFirst: (args: FindFirstArgs) => Effect.Effect<unknown, unknown>) =>
  Layer.succeed(PrismaService, { agentMemory: { findFirst } } as never);

const storedPrisma = prismaWith(({ where }) =>
  Effect.succeed(
    Array.findFirst(
      storedMemories,
      (memory) =>
        memory.id === where.id &&
        memory.organizationId === where.organizationId &&
        memory.scopeKey === where.scopeKey,
    ).pipe(
      Option.map(({ text }) => ({ text })),
      Option.getOrNull,
    ),
  ),
);

const action = (overrides: Partial<CircleAgentActionRecord>): CircleAgentActionRecord => ({
  id: "action_1",
  kind: "connection",
  effect: "write",
  toolkit: Option.some("linear"),
  toolName: "LINEAR_CREATE_ISSUE",
  status: "succeeded",
  targetUrl: Option.none(),
  targetRef: Option.none(),
  failureCategory: Option.none(),
  createdAt: new Date(0),
  completedAt: Option.none(),
  ...overrides,
});

interface MemoryActionOptions {
  readonly kind: "remember" | "forget";
  readonly status: CircleAgentActionRecord["status"];
  readonly memoryId: string;
}

const memoryAction = ({ kind, status, memoryId }: MemoryActionOptions) =>
  action({
    kind,
    status,
    toolkit: Option.none(),
    toolName: kind === "remember" ? "Remember" : "Forget",
    targetRef: Option.some(memoryId),
  });

const report = (actions: ReadonlyArray<CircleAgentActionRecord>) =>
  loadTurnReport({ actions, member, circle, organizationId: ORGANIZATION_ID });

describe("hasRecordedChange", () => {
  it("is false when the turn only read", () => {
    expect(hasRecordedChange([action({ effect: "read" }), action({ effect: "read" })])).toBe(false);
  });

  it("is false for an empty ledger", () => {
    expect(hasRecordedChange([])).toBe(false);
  });

  it.each(["succeeded", "failed", "started"] as const)("is true for a %s write", (status) => {
    expect(hasRecordedChange([action({ effect: "read" }), action({ status })])).toBe(true);
  });
});

describe("loadTurnReport", () => {
  it.effect("reports only a pin or check back that failed or never finished", () =>
    report([
      action({
        kind: "bookmark",
        toolkit: Option.none(),
        toolName: "PinToCircle",
        targetUrl: Option.some("https://example.com/runbook"),
        targetRef: Option.some("Rollback runbook"),
      }),
      action({ kind: "bookmark", toolkit: Option.none(), status: "failed" }),
      action({
        kind: "checkBack",
        toolkit: Option.none(),
        toolName: "ScheduleCheckBack",
        targetRef: Option.some("check_back_1"),
      }),
      action({ kind: "checkBack", toolkit: Option.none(), status: "failed" }),
      action({ kind: "checkBack", toolkit: Option.none(), status: "started" }),
    ]).pipe(
      Effect.tap((entries) =>
        Effect.sync(() =>
          expect(entries).toEqual([
            ReplyFooterEntry.line({ text: "Couldn't pin that link." }),
            ReplyFooterEntry.line({ text: "Couldn't schedule the check back." }),
            ReplyFooterEntry.line({
              text: "A check back may not have been set. Mention me again if you still want one.",
            }),
          ]),
        ),
      ),
      Effect.provide(storedPrisma),
    ),
  );

  it.effect(
    "reports only a note, routine or watch that failed or never finished, and never a direct message read",
    () =>
      report([
        action({ kind: "note", toolkit: Option.none(), toolName: "WriteNote" }),
        action({ kind: "note", toolkit: Option.none(), status: "failed" }),
        action({ kind: "note", toolkit: Option.none(), status: "started" }),
        action({ kind: "routine", toolkit: Option.none(), toolName: "StartRoutine" }),
        action({ kind: "routine", toolkit: Option.none(), status: "failed" }),
        action({ kind: "routine", toolkit: Option.none(), status: "started" }),
        action({ kind: "watch", toolkit: Option.none(), toolName: "StartWatch" }),
        action({ kind: "watch", toolkit: Option.none(), status: "failed" }),
        action({ kind: "watch", toolkit: Option.none(), status: "started" }),
        action({
          kind: "dmRead",
          effect: "read",
          toolkit: Option.none(),
          toolName: "ReadMyDirectMessages",
        }),
      ]).pipe(
        Effect.tap((entries) =>
          Effect.sync(() =>
            expect(entries).toEqual([
              ReplyFooterEntry.line({ text: "Couldn't save that note." }),
              ReplyFooterEntry.line({
                text: "A note may not have been saved. Check the notepad before asking again.",
              }),
              ReplyFooterEntry.line({ text: "Couldn't set up that routine." }),
              ReplyFooterEntry.line({
                text: "A routine may not have been set up. Check the notepad before asking again.",
              }),
              ReplyFooterEntry.line({ text: "Couldn't start that watch." }),
              ReplyFooterEntry.line({
                text: "A watch may not have started. Check the notepad before asking again.",
              }),
            ]),
          ),
        ),
        Effect.provide(storedPrisma),
      ),
  );

  it.effect("reports connection writes by state and never reports reads", () =>
    report([
      action({ effect: "read", toolName: "LINEAR_LIST_ISSUES" }),
      action({
        targetUrl: Option.some("https://linear.app/acme/issue/ENG-42"),
        targetRef: Option.some("ENG-42"),
      }),
      action({ status: "failed", failureCategory: Option.some("no_permission") }),
      action({ status: "started", toolkit: Option.none() }),
    ]).pipe(
      Effect.tap((entries) =>
        Effect.sync(() =>
          expect(entries).toEqual([
            ReplyFooterEntry.action({
              toolkitSlug: "linear",
              state: "succeeded",
              targetUrl: "https://linear.app/acme/issue/ENG-42",
              targetRef: "ENG-42",
              failureCategory: null,
              member: replyMember,
            }),
            ReplyFooterEntry.action({
              toolkitSlug: "linear",
              state: "failed",
              targetUrl: null,
              targetRef: null,
              failureCategory: "no_permission",
              member: replyMember,
            }),
            ReplyFooterEntry.action({
              toolkitSlug: null,
              state: "unknown",
              targetUrl: null,
              targetRef: null,
              failureCategory: null,
              member: replyMember,
            }),
          ]),
        ),
      ),
      Effect.provide(storedPrisma),
    ),
  );

  it.effect("loads the text of a memory remembered or forgotten in the circle", () =>
    report([
      memoryAction({ kind: "remember", status: "succeeded", memoryId: "memory_circle" }),
      memoryAction({ kind: "forget", status: "succeeded", memoryId: "memory_circle" }),
    ]).pipe(
      Effect.tap((entries) =>
        Effect.sync(() =>
          expect(entries).toEqual([
            ReplyFooterEntry.remembered({ circle: replyCircle, fact: "Ship on Friday" }),
            ReplyFooterEntry.forgot({ circle: replyCircle, fact: "Ship on Friday" }),
          ]),
        ),
      ),
      Effect.provide(storedPrisma),
    ),
  );

  it.effect("reports a failed or unfinished memory change as not made", () =>
    report([
      memoryAction({ kind: "remember", status: "failed", memoryId: "memory_circle" }),
      memoryAction({ kind: "forget", status: "started", memoryId: "memory_circle" }),
    ]).pipe(
      Effect.tap((entries) =>
        Effect.sync(() =>
          expect(entries).toEqual([
            ReplyFooterEntry.memoryChangeFailed({ kind: "remember" }),
            ReplyFooterEntry.memoryChangeFailed({ kind: "forget" }),
          ]),
        ),
      ),
      Effect.provide(storedPrisma),
    ),
  );

  it.effect("gives a null fact for a missing memory or one outside the circle's scope", () =>
    report([
      memoryAction({ kind: "remember", status: "succeeded", memoryId: "memory_missing" }),
      memoryAction({ kind: "remember", status: "succeeded", memoryId: "memory_other" }),
      memoryAction({ kind: "forget", status: "succeeded", memoryId: "memory_workspace" }),
      action({ kind: "remember", toolkit: Option.none(), targetRef: Option.none() }),
    ]).pipe(
      Effect.tap((entries) =>
        Effect.sync(() =>
          expect(entries).toEqual([
            ReplyFooterEntry.remembered({ circle: replyCircle, fact: null }),
            ReplyFooterEntry.remembered({ circle: replyCircle, fact: null }),
            ReplyFooterEntry.forgot({ circle: replyCircle, fact: null }),
            ReplyFooterEntry.remembered({ circle: replyCircle, fact: null }),
          ]),
        ),
      ),
      Effect.provide(storedPrisma),
    ),
  );

  it.effect("gives a null fact when the read fails or dies", () =>
    Effect.gen(function* () {
      const failed = yield* report([
        memoryAction({ kind: "remember", status: "succeeded", memoryId: "memory_circle" }),
      ]).pipe(
        Effect.provide(
          prismaWith(() =>
            Effect.fail(
              new PrismaConnectionError({
                cause: {} as never,
                operation: "findFirst",
                model: "AgentMemory",
              }),
            ),
          ),
        ),
      );
      const died = yield* report([
        memoryAction({ kind: "forget", status: "succeeded", memoryId: "memory_circle" }),
      ]).pipe(Effect.provide(prismaWith(() => Effect.die(new Error("driver failure")))));

      expect(failed).toEqual([ReplyFooterEntry.remembered({ circle: replyCircle, fact: null })]);
      expect(died).toEqual([ReplyFooterEntry.forgot({ circle: replyCircle, fact: null })]);
    }),
  );

  it.effect("gives a null fact when the read times out", () =>
    Effect.gen(function* () {
      const fiber = yield* report([
        memoryAction({ kind: "remember", status: "succeeded", memoryId: "memory_circle" }),
      ]).pipe(Effect.provide(prismaWith(() => Effect.never)), Effect.fork);

      yield* TestClock.adjust(MEMORY_TEXT_TIMEOUT);

      const entries = yield* Fiber.join(fiber);

      expect(entries).toEqual([ReplyFooterEntry.remembered({ circle: replyCircle, fact: null })]);
    }),
  );
});
