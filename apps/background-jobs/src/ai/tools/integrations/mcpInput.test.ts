import type { McpToolInvocation, McpToolOutput } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  AnalyticsService,
  RedisClientService,
  resolveMcpInputRequest,
} from "@reintersect/effect/services";
import {
  Chunk,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Queue,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { mcpOutputsWithInput } from "./mcpInput";

const TURN = {
  conversationId: "input-chat",
  user: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
};

const INPUT_REQUIRED: McpToolOutput = {
  status: "input-required",
  connectorId: "connector-linear",
  requests: [
    {
      key: "details",
      method: "elicitation/create",
      mode: "form",
      message: "Which project?",
      requestedSchema: {
        type: "object",
        properties: { project: { type: "string", enum: ["web", "api"] } },
        required: ["project"],
      },
    },
  ],
  requestState: "state-1",
};

const COMPLETED: McpToolOutput = {
  status: "completed",
  isError: false,
  text: "Created ENG-12",
  truncated: false,
};

const makeHarness = Effect.gen(function* () {
  const store = yield* Ref.make(new Map<string, string>());
  const wake = yield* Deferred.make<void>();
  const captured = yield* Ref.make<ReadonlyArray<readonly [string, unknown]>>([]);
  const calls = yield* Ref.make<ReadonlyArray<McpToolInvocation>>([]);

  const redis = {
    get: (key: string) => Effect.map(Ref.get(store), (values) => values.get(key) ?? null),
    set: (key: string, value: string) =>
      Ref.update(store, (values) => new Map(values).set(key, value)).pipe(Effect.as(true)),
    setIfAbsent: (key: string, value: string) =>
      Ref.modify(store, (values) =>
        values.has(key) ? [false, values] : [true, new Map(values).set(key, value)],
      ),
    oneShot: (id: string) => ({
      id,
      await: Deferred.await(wake),
      send: Deferred.succeed(wake, undefined),
    }),
  };
  const analytics = {
    forSubject: () => ({
      capture: (name: string, properties: unknown) =>
        Ref.update(captured, (events) => [...events, [name, properties] as const]),
    }),
  };
  const tool = {
    connectorName: "Linear",
    toolName: "create_issue",
    call: (invocation: McpToolInvocation) =>
      Ref.update(calls, (all) => [...all, invocation]).pipe(Effect.as(COMPLETED)),
  };

  return {
    wake,
    captured,
    calls,
    tool,
    layer: Layer.mergeAll(
      Layer.succeed(RedisClientService, redis as never),
      Layer.succeed(AnalyticsService, analytics as never),
    ),
  };
});

const startOutputs = (
  tool: Effect.Effect.Success<typeof makeHarness>["tool"],
  first: McpToolOutput,
) =>
  Effect.gen(function* () {
    const outputs = yield* Queue.unbounded<unknown>();
    const fiber = yield* mcpOutputsWithInput({
      turn: TURN,
      tool,
      input: { title: "Fix login" },
      toolCallId: "call-1",
      first,
    }).pipe(
      Stream.runForEach((output) => Queue.offer(outputs, output)),
      Effect.fork,
    );

    return { outputs, fiber };
  });

describe("mcpOutputsWithInput", () => {
  it.effect("passes a finished result straight through", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness;

      yield* Effect.gen(function* () {
        const { outputs, fiber } = yield* startOutputs(harness.tool, COMPLETED);

        yield* Fiber.join(fiber);

        expect(Chunk.toReadonlyArray(yield* Queue.takeAll(outputs))).toEqual([COMPLETED]);
        expect(yield* Ref.get(harness.calls)).toEqual([]);
      }).pipe(Effect.provide(harness.layer));
    }),
  );

  it.effect("asks the member, then retries the tool with their answers", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness;

      yield* Effect.gen(function* () {
        const { outputs, fiber } = yield* startOutputs(harness.tool, INPUT_REQUIRED);
        const requested = yield* Queue.take(outputs);

        expect(requested).toEqual({
          status: "input-requested",
          requestId: expect.any(String),
          connectorId: "connector-linear",
          connectorName: "Linear",
          toolTitle: "create_issue",
          memberId: "member-1",
          requests: INPUT_REQUIRED.status === "input-required" ? INPUT_REQUIRED.requests : [],
          expiresAt: Duration.toMillis(Duration.minutes(15)),
        });

        const { requestId } = requested as { readonly requestId: string };

        yield* resolveMcpInputRequest(requestId, {
          _tag: "Answered",
          answers: { details: { project: "web" } },
        });
        yield* Deferred.succeed(harness.wake, undefined);
        yield* Fiber.join(fiber);

        expect(Chunk.toReadonlyArray(yield* Queue.takeAll(outputs))).toEqual([COMPLETED]);
        expect(yield* Ref.get(harness.calls)).toEqual([
          {
            arguments: { title: "Fix login" },
            inputResponses: { details: { action: "accept", content: { project: "web" } } },
            requestState: "state-1",
          },
        ]);
        expect(yield* Ref.get(harness.captured)).toEqual([]);
      }).pipe(Effect.provide(harness.layer));
    }),
  );

  it.effect("declines on the member's behalf when they skip", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness;

      yield* Effect.gen(function* () {
        const { outputs, fiber } = yield* startOutputs(harness.tool, INPUT_REQUIRED);
        const { requestId } = (yield* Queue.take(outputs)) as { readonly requestId: string };

        yield* resolveMcpInputRequest(requestId, { _tag: "Declined" });
        yield* Deferred.succeed(harness.wake, undefined);
        yield* Fiber.join(fiber);

        expect(yield* Ref.get(harness.calls)).toEqual([
          expect.objectContaining({ inputResponses: { details: { action: "decline" } } }),
        ]);
      }).pipe(Effect.provide(harness.layer));
    }),
  );

  it.effect("gives up after the deadline without calling the tool again", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness;

      yield* Effect.gen(function* () {
        const { outputs, fiber } = yield* startOutputs(harness.tool, INPUT_REQUIRED);

        yield* Queue.take(outputs);
        yield* TestClock.adjust(Duration.minutes(16));
        yield* Fiber.join(fiber);

        expect(Chunk.toReadonlyArray(yield* Queue.takeAll(outputs))).toEqual([INPUT_REQUIRED]);
        expect(yield* Ref.get(harness.calls)).toEqual([]);
        expect(yield* Ref.get(harness.captured)).toEqual([
          [
            "agent_tool_input_resolved",
            expect.objectContaining({
              connector_id: "connector-linear",
              resolution: "expired",
              ended_by: "timeout",
              field_count: 0,
            }),
          ],
        ]);
      }).pipe(Effect.provide(harness.layer));
    }),
  );
});
