import { Tool, Toolkit } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Runtime, Schema, Stream } from "effect";
import { identity } from "effect/Function";
import { InvocationStatus } from "./annotations";
import { effectStreamToolToAiSdkTool, effectToolkitToAiSdkToolset } from "./effectToolToAiSdkTool";

const GetCircles = Tool.make("GetCircles", {
  description: "List circles.",
  parameters: { limit: Schema.Number },
  success: Schema.Struct({ ok: Schema.Boolean }),
})
  .annotate(Tool.Title, "Get Circles")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(InvocationStatus, { invoking: "Loading circles", invoked: "Loaded circles" });

const GetConversations = Tool.make("GetConversations", {
  description: "List conversations.",
  parameters: { circleId: Schema.String },
  success: Schema.Struct({ ok: Schema.Boolean }),
});

class ExpectedToolError extends Schema.TaggedError<ExpectedToolError>()("ExpectedToolError", {
  code: Schema.Literal("NOT_FOUND"),
  path: Schema.String,
}) {}

const FailExpectedly = Tool.make("FailExpectedly", {
  description: "Fail with a declared error.",
  parameters: {},
  success: Schema.Struct({ ok: Schema.Boolean }),
  failure: ExpectedToolError,
});

const TestToolkit = Toolkit.make(GetCircles, GetConversations, FailExpectedly);

const TestToolkitLive = TestToolkit.toLayer(
  Effect.succeed({
    GetCircles: () => Effect.succeed({ ok: true }),
    GetConversations: () => Effect.succeed({ ok: true }),
    FailExpectedly: () =>
      Effect.fail(new ExpectedToolError({ code: "NOT_FOUND", path: "missing.ts" })),
  }),
);

const StreamDates = Tool.make("StreamDates", {
  description: "Stream dates.",
  parameters: {},
  success: Schema.Struct({ at: Schema.DateFromString }),
});

const toolset = effectToolkitToAiSdkToolset({
  toolkit: TestToolkit,
  runtime: Runtime.defaultRuntime,
  transformToolEffect: identity,
}).pipe(Effect.provide(TestToolkitLive));

describe("effectToolkitToAiSdkToolset", () => {
  it.effect("carries Tool.Title, the tool hints and the invocation status into metadata", () =>
    Effect.gen(function* () {
      const tools = yield* toolset;

      expect(tools.GetCircles.title).toBe("Get Circles");
      expect(tools.GetCircles.metadata).toStrictEqual({
        title: "Get Circles",
        annotations: { readOnly: true, destructive: false, idempotent: true, openWorld: false },
      });
      expect(tools.GetCircles._meta).toEqual({
        "openai/toolInvocation/invoking": "Loading circles",
        "openai/toolInvocation/invoked": "Loaded circles",
      });
    }),
  );

  it.effect("leaves title unset without a Tool.Title annotation and reports hint defaults", () =>
    // regression: title used to be filled with the machine name, so an unannotated
    // tool reported "GetConversations" as its human-readable title
    Effect.gen(function* () {
      const tools = yield* toolset;

      expect(tools.GetConversations.title).toBeUndefined();
      expect(tools.GetConversations.metadata).toStrictEqual({
        annotations: { readOnly: false, destructive: true, idempotent: false, openWorld: true },
        title: undefined,
      });
      expect(tools.GetConversations._meta).toBeUndefined();
    }),
  );

  it.effect("keys the toolset by tool name", () =>
    Effect.gen(function* () {
      const tools = yield* toolset;

      expect(Object.keys(tools)).toStrictEqual([
        "GetCircles",
        "GetConversations",
        "FailExpectedly",
      ]);
    }),
  );

  it.effect("hands the tool call id to transformToolEffect", () =>
    Effect.gen(function* () {
      const seen: string[] = [];
      const tools = yield* effectToolkitToAiSdkToolset({
        toolkit: TestToolkit,
        runtime: Runtime.defaultRuntime,
        transformToolEffect: (effect, { toolCallId }) =>
          Effect.tap(effect, () =>
            Effect.sync(() => {
              seen.push(toolCallId);
            }),
          ),
      }).pipe(Effect.provide(TestToolkitLive));

      const result = yield* Effect.promise(async () =>
        tools.GetCircles.execute({ limit: 1 }, { toolCallId: "call_1", messages: [], context: {} }),
      );

      expect(result).toStrictEqual({ ok: true });
      expect(seen).toStrictEqual(["call_1"]);
    }),
  );
  it("encodes declared failures as stable JSON errors", async () => {
    const tools = await Effect.runPromise(toolset);
    const encoded = JSON.stringify({
      error: { code: "NOT_FOUND", path: "missing.ts", _tag: "ExpectedToolError" },
    });

    await expect(tools.FailExpectedly.execute?.({}, {} as never)).rejects.toThrow(encoded);
    await expect(tools.FailExpectedly.execute?.({}, {} as never)).rejects.toSatisfy(
      (error) => String(error) === encoded,
    );
  });
});

describe("effectStreamToolToAiSdkTool", () => {
  it("validates and encodes every preliminary output", async () => {
    const streamTool = effectStreamToolToAiSdkTool({
      tool: StreamDates,
      handle: () =>
        Effect.succeed(
          Stream.fromIterable([
            { at: new Date("2026-08-28T10:00:00.000Z") },
            { at: new Date("2026-08-28T11:00:00.000Z") },
          ]),
        ),
      runtime: Runtime.defaultRuntime,
      transformToolEffect: identity,
    });

    const result = streamTool.execute?.({}, {} as never);
    const iterable = result as AsyncIterable<unknown> | undefined;

    expect(result).not.toBeInstanceOf(Promise);
    expect(typeof iterable?.[Symbol.asyncIterator]).toBe("function");

    const values = await Array.fromAsync(iterable as AsyncIterable<unknown>);

    expect(values).toStrictEqual([
      { at: "2026-08-28T10:00:00.000Z" },
      { at: "2026-08-28T11:00:00.000Z" },
    ]);
  });
});
