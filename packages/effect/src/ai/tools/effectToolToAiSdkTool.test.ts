import { Tool, Toolkit } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Runtime, Schema } from "effect";
import { identity } from "effect/Function";
import { effectToolkitToAiSdkToolset } from "./effectToolToAiSdkTool";

const GetCircles = Tool.make("GetCircles", {
  description: "List circles.",
  parameters: { limit: Schema.Number },
  success: Schema.Struct({ ok: Schema.Boolean }),
})
  .annotate(Tool.Title, "Get Circles")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const GetConversations = Tool.make("GetConversations", {
  description: "List conversations.",
  parameters: { circleId: Schema.String },
  success: Schema.Struct({ ok: Schema.Boolean }),
});

const TestToolkit = Toolkit.make(GetCircles, GetConversations);

const TestToolkitLive = TestToolkit.toLayer(
  Effect.succeed({
    GetCircles: () => Effect.succeed({ ok: true }),
    GetConversations: () => Effect.succeed({ ok: true }),
  }),
);

const toolset = effectToolkitToAiSdkToolset({
  toolkit: TestToolkit,
  runtime: Runtime.defaultRuntime,
  transformToolEffect: identity,
}).pipe(Effect.provide(TestToolkitLive));

describe("effectToolkitToAiSdkToolset", () => {
  it.effect("carries Tool.Title and the tool hints into title and metadata", () =>
    Effect.gen(function* () {
      const tools = yield* toolset;

      expect(tools.GetCircles.title).toBe("Get Circles");
      expect(tools.GetCircles.metadata).toStrictEqual({
        title: "Get Circles",
        annotations: { readOnly: true, destructive: false, idempotent: true, openWorld: false },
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
    }),
  );

  it.effect("keys the toolset by tool name", () =>
    Effect.gen(function* () {
      const tools = yield* toolset;

      expect(Object.keys(tools)).toStrictEqual(["GetCircles", "GetConversations"]);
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
});
