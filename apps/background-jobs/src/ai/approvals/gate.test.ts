import type { ToolApprovalSummary, ToolApprovalTurn } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { jsonSchema, tool } from "ai";
import { Chunk, Deferred, Effect, Exit, Fiber, identity, Layer, Queue, Stream } from "effect";
import { vi } from "vitest";
import { toolArgumentsDigest } from "./digest";
import { makeToolApprovalGate, requireToolApproval, ToolApprovalGateMissingError } from "./gate";

const CONVERSATION_ID = "tool-approval-chat";

const TURN: ToolApprovalTurn = {
  conversationId: CONVERSATION_ID,
  user: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
  agentKind: "reintersect",
};

const SUMMARY: ToolApprovalSummary = {
  appName: "Acme Tickets",
  toolTitle: "Close ticket",
  summary: "Close ticket ACME-42",
  arguments: [{ label: "Ticket", value: "ACME-42" }],
  destructive: true,
};

const INPUT = { ticket: "ACME-42" };

const drain = (outputs: Queue.Queue<unknown>) =>
  Queue.takeAll(outputs).pipe(Effect.map(Chunk.toReadonlyArray));

const makeWake = Effect.gen(function* () {
  const wake = yield* Deferred.make<void>();
  const redis = {
    oneShot: (id: string) => ({
      id,
      await: Deferred.await(wake),
      send: Deferred.succeed(wake, undefined),
    }),
  };

  return { wake, layer: Layer.succeed(RedisClientService, redis as never) };
});

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: { id: CONVERSATION_ID, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
  });
});

const makeTools = () => {
  const run = vi.fn(async ({ ticket }: { ticket: string }) => ({ closed: ticket }));
  const closeTicket = tool({
    description: "Close a ticket",
    inputSchema: jsonSchema<{ ticket: string }>({
      type: "object",
      properties: { ticket: { type: "string" } },
    }),
    execute: run,
    toModelOutput: ({ output }) => ({ type: "text", value: `closed ${output.closed}` }),
  });
  const listTickets = tool({
    description: "List tickets",
    inputSchema: jsonSchema<Record<string, never>>({ type: "object", properties: {} }),
    execute: async () => ({ tickets: [] }),
  });

  return {
    run,
    listTickets,
    tools: {
      CloseTicket: requireToolApproval({
        tool: closeTicket,
        describe: () => Effect.succeed(SUMMARY),
      }),
      ListTickets: listTickets,
    },
  };
};

interface ExecuteOptions {
  readonly toolCallId: string;
  readonly abortSignal?: AbortSignal;
}

const executeGated = Effect.fn("test.executeGated")(function* ({
  toolCallId,
  abortSignal,
}: ExecuteOptions) {
  const outputs = yield* Queue.unbounded<unknown>();
  const { run, tools } = makeTools();
  const gate = yield* makeToolApprovalGate(TURN);
  const gated = gate.apply(tools);
  const iterable = gated.CloseTicket.execute(INPUT, {
    toolCallId,
    messages: [],
    context: {},
    abortSignal,
  } as never) as AsyncIterable<unknown>;
  const fiber = yield* Stream.fromAsyncIterable(iterable, identity).pipe(
    Stream.runForEach((output) => Queue.offer(outputs, output)),
    Effect.fork,
  );

  return { run, gated, outputs, fiber };
});

const decide = Effect.fn("test.decide")(function* (status: "Approved" | "Denied") {
  const db = yield* PrismaService;

  yield* db.agentToolApproval.updateMany({
    where: { conversationId: CONVERSATION_ID },
    data: { status, decidedAt: new Date() },
  });
});

describe("tool approval gate", () => {
  it.effect("leaves tools without a declared approval untouched", () =>
    Effect.gen(function* () {
      const { listTickets, tools } = makeTools();
      const gate = yield* makeToolApprovalGate(TURN);
      const gated = gate.apply(tools);

      expect(gated.ListTickets).toBe(listTickets);
      expect(gated.CloseTicket.execute).not.toBe(tools.CloseTicket.execute);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          Layer.succeed(RedisClientService, {} as never),
        ),
      ),
    ),
  );

  it.effect("runs an input its condition exempts without opening an approval", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const run = vi.fn(async ({ ticket }: { ticket: string }) => ({ closed: ticket }));
      const closeTicket = tool({
        description: "Close a ticket",
        inputSchema: jsonSchema<{ ticket: string }>({
          type: "object",
          properties: { ticket: { type: "string" } },
        }),
        execute: run,
      });
      const gate = yield* makeToolApprovalGate(TURN);
      const gated = gate.apply({
        CloseTicket: requireToolApproval({
          tool: closeTicket,
          describe: () => Effect.succeed(SUMMARY),
          when: ({ ticket }) => ticket !== "ACME-1",
        }),
      });

      const output = yield* Effect.promise(async () =>
        gated.CloseTicket.execute({ ticket: "ACME-1" }, {
          toolCallId: "call-exempt",
          messages: [],
          context: {},
        } as never),
      );

      expect(output).toEqual({ closed: "ACME-1" });
      expect(run).toHaveBeenCalledTimes(1);
      expect(yield* db.agentToolApproval.count({})).toBe(0);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          Layer.succeed(RedisClientService, {} as never),
        ),
      ),
    ),
  );

  it.effect("refuses to run a tool that needs approval when no gate wrapped it", () =>
    Effect.gen(function* () {
      const { run, tools } = makeTools();

      const failure = yield* Effect.tryPromise(async () =>
        tools.CloseTicket.execute(INPUT, {
          toolCallId: "call-ungated",
          messages: [],
          context: {},
        } as never),
      ).pipe(Effect.flip);

      expect(failure.error).toBeInstanceOf(ToolApprovalGateMissingError);
      expect(run).not.toHaveBeenCalled();
    }),
  );

  it.effect("pauses on a pending approval and runs the tool once it is approved", () =>
    Effect.gen(function* () {
      const { wake, layer } = yield* makeWake;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConversation;

        const { run, outputs, fiber } = yield* executeGated({ toolCallId: "call-approve" });
        const requested = yield* Queue.take(outputs);
        const stored = yield* db.agentToolApproval.findUniqueOrThrow({
          where: {
            conversationId_toolCallId_itemIndex: {
              conversationId: CONVERSATION_ID,
              toolCallId: "call-approve",
              itemIndex: 0,
            },
          },
        });

        expect(requested).toEqual({
          ...SUMMARY,
          status: "approval-requested",
          approvalId: stored.id,
          expiresAt: stored.expiresAt.getTime(),
        });
        expect(stored).toMatchObject({
          memberId: BRUNO_MEMBER_ID,
          toolName: "CloseTicket",
          status: "Pending",
          argumentsDigest: toolArgumentsDigest(INPUT),
        });
        expect(stored.expiresAt.getTime()).toBe(15 * 60 * 1000);
        expect(run).not.toHaveBeenCalled();

        yield* decide("Approved");
        yield* Deferred.succeed(wake, undefined);
        yield* Fiber.join(fiber);

        expect(yield* drain(outputs)).toEqual(expect.arrayContaining([{ closed: "ACME-42" }]));
        expect(run).toHaveBeenCalledTimes(1);
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns a denial without running the tool and explains it to the model", () =>
    Effect.gen(function* () {
      const { wake, layer } = yield* makeWake;

      yield* Effect.gen(function* () {
        yield* seedConversation;

        const { run, gated, outputs, fiber } = yield* executeGated({ toolCallId: "call-deny" });
        const requested = yield* Queue.take(outputs);

        yield* decide("Denied");
        yield* Deferred.succeed(wake, undefined);
        yield* Fiber.join(fiber);

        const [denied] = yield* drain(outputs);

        const modelOutput = yield* Effect.promise(async () =>
          gated.CloseTicket.toModelOutput?.({
            toolCallId: "call-deny",
            input: INPUT,
            output: denied as never,
          }),
        );

        expect(denied).toMatchObject({
          status: "denied",
          approvalId: (requested as { approvalId: string }).approvalId,
        });
        expect(modelOutput).toMatchObject({ type: "text" });
        expect(run).not.toHaveBeenCalled();
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("never runs a call again once its approval was decided", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeWake;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConversation;
        yield* db.agentToolApproval.create({
          data: {
            conversationId: CONVERSATION_ID,
            toolCallId: "call-replayed",
            memberId: BRUNO_MEMBER_ID,
            toolName: "CloseTicket",
            argumentsDigest: toolArgumentsDigest(INPUT),
            status: "Approved",
            expiresAt: new Date(15 * 60 * 1000),
          },
        });

        const { run, outputs, fiber } = yield* executeGated({ toolCallId: "call-replayed" });

        yield* Fiber.join(fiber);

        expect(yield* drain(outputs)).toEqual([
          expect.objectContaining({ status: "not-repeated" }),
        ]);
        expect(run).not.toHaveBeenCalled();
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("expires a pending approval past its deadline and captures the outcome once", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeWake;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedConversation;
        yield* db.agentToolApproval.create({
          data: {
            conversationId: CONVERSATION_ID,
            toolCallId: "call-late",
            memberId: BRUNO_MEMBER_ID,
            toolName: "CloseTicket",
            argumentsDigest: toolArgumentsDigest(INPUT),
            expiresAt: new Date(0),
          },
        });

        const { run, outputs, fiber } = yield* executeGated({ toolCallId: "call-late" });

        yield* Fiber.join(fiber);

        const stored = yield* db.agentToolApproval.findFirstOrThrow({
          where: { toolCallId: "call-late" },
        });
        const events = yield* posthog.getCapturedEvents;

        expect(yield* drain(outputs)).toEqual(
          expect.arrayContaining([expect.objectContaining({ status: "expired" })]),
        );
        expect(stored.status).toBe("Expired");
        expect(run).not.toHaveBeenCalled();
        expect(events.filter(({ event }) => event === "agent_tool_approval_decided")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              approval_id: stored.id,
              decision: "expired",
              ended_by: "timeout",
              agent_kind: "reintersect",
            }),
          }),
        ]);
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("expires the approval when the turn stops while it waits", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeWake;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConversation;

        const controller = yield* Effect.sync(() => new AbortController());
        const { run, outputs, fiber } = yield* executeGated({
          toolCallId: "call-stopped",
          abortSignal: controller.signal,
        });

        yield* Queue.take(outputs);

        controller.abort();

        const exit = yield* Fiber.await(fiber);
        const stored = yield* db.agentToolApproval.findFirstOrThrow({
          where: { toolCallId: "call-stopped" },
        });

        expect(Exit.isFailure(exit)).toBe(true);
        expect(stored.status).toBe("Expired");
        expect(run).not.toHaveBeenCalled();
      }).pipe(Effect.provide(layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
