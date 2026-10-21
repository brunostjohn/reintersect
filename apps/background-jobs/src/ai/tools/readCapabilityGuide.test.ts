import { Tool, Toolkit } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { Context, Effect, identity, Runtime } from "effect";
import { CAPABILITY_SECTION } from "#ai/prompts/capabilitySection";
import { CAPABILITY_GUIDE } from "./capabilityGuide";
import { ReadCapabilityGuide, ReadCapabilityGuideLive } from "./readCapabilityGuide";
import { AgentOnlyReintersectToolkit, ReintersectToolkit } from "./reintersectToolkit";

const toolkit = Toolkit.make(ReadCapabilityGuide);
const tools = effectToolkitToAiSdkToolset({
  toolkit,
  runtime: Runtime.defaultRuntime,
  transformToolEffect: identity,
}).pipe(Effect.provide(toolkit.toLayer({ ReadCapabilityGuide: ReadCapabilityGuideLive })));

describe("ReadCapabilityGuide", () => {
  it.effect("returns the guide through the tool adapter without any service dependencies", () =>
    Effect.gen(function* () {
      const offered = yield* tools;
      const result = yield* Effect.promise(() =>
        Promise.resolve(
          offered.ReadCapabilityGuide.execute?.(
            {},
            { toolCallId: "guide", messages: [], context: {} },
          ),
        ),
      );

      expect(result).toBe(CAPABILITY_GUIDE);
    }),
  );

  it("is an agent-only, read-only tool with no external effects", () => {
    expect(AgentOnlyReintersectToolkit.tools.ReadCapabilityGuide).toBe(ReadCapabilityGuide);
    expect(Object.keys(ReintersectToolkit.tools)).not.toContain("ReadCapabilityGuide");
    expect(Context.get(ReadCapabilityGuide.annotations, Tool.Readonly)).toBe(true);
    expect(Context.get(ReadCapabilityGuide.annotations, Tool.Destructive)).toBe(false);
    expect(Context.get(ReadCapabilityGuide.annotations, Tool.Idempotent)).toBe(true);
    expect(Context.get(ReadCapabilityGuide.annotations, Tool.OpenWorld)).toBe(false);
  });

  it("keeps routine prompt overhead bounded and the detailed guide on demand", () => {
    expect(CAPABILITY_SECTION.length).toBeLessThan(2200);
    expect(CAPABILITY_SECTION).not.toContain(CAPABILITY_GUIDE);
  });
});
