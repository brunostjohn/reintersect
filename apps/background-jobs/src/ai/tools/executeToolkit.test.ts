import { Tool } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { Context, Effect, Option, Runtime, Schema } from "effect";
import { identity } from "effect/Function";
import { GetRecentActivity } from "./getRecentActivity";
import { SentenceText } from "./lib";
import {
  AgentOnlyReintersectToolkit,
  ExecuteToolkit,
  ExecuteToolkitLive,
  FullReintersectToolkit,
  PrivateConversationToolkit,
  ReintersectToolkit,
} from "./reintersectToolkit";
import { ReportProgressLive } from "./reportProgress";
import { TaskCompleteLive } from "./taskComplete";
import { TaskFailedLive } from "./taskFailed";

const toolset = effectToolkitToAiSdkToolset({
  toolkit: ExecuteToolkit,
  runtime: Runtime.defaultRuntime,
  transformToolEffect: identity,
}).pipe(Effect.provide(ExecuteToolkitLive));

describe("ExecuteToolkit", () => {
  it.effect("exposes exactly the two tools that end an execute turn", () =>
    Effect.gen(function* () {
      const tools = yield* toolset;

      expect(Object.keys(tools).sort()).toStrictEqual(["TaskComplete", "TaskFailed"]);
    }),
  );

  it("carries ReportProgress on the agent-only toolkit, so chat runs get it too", () => {
    expect(Object.keys(AgentOnlyReintersectToolkit.tools)).toContain("ReportProgress");
    expect(Object.keys(ExecuteToolkit.tools)).not.toContain("ReportProgress");
  });

  it("annotates ReportProgress as a non-destructive, non-idempotent write", () => {
    const { annotations } = AgentOnlyReintersectToolkit.tools.ReportProgress;
    const annotation = <A, I>(tag: Context.Tag<I, A>) =>
      Option.getOrNull(Context.getOption(annotations, tag));

    expect(annotation(Tool.Title)).toBe("Report Progress");
    expect(annotation(Tool.Readonly)).toBe(false);
    expect(annotation(Tool.Destructive)).toBe(false);
    expect(annotation(Tool.Idempotent)).toBe(false);
    expect(annotation(Tool.OpenWorld)).toBe(false);
  });

  it("keeps every agent-only tool off the toolkit that is re-exported to MCP", () => {
    const mcpToolNames = Object.keys(ReintersectToolkit.tools);

    expect(mcpToolNames).not.toContain("ReportProgress");
    expect(mcpToolNames).not.toContain("CheckConnections");
    expect(mcpToolNames).not.toContain("TaskComplete");
    expect(mcpToolNames).not.toContain("TaskFailed");
    expect(mcpToolNames).not.toContain("GetRecentActivity");
    expect(mcpToolNames).not.toContain("GetComponentDetails");
    expect(Object.keys(AgentOnlyReintersectToolkit.tools)).toContain("GetComponentDetails");
  });

  it("keeps GetRecentActivity on its own private-conversation toolkit", () => {
    expect(Object.keys(PrivateConversationToolkit.tools)).toStrictEqual(["GetRecentActivity"]);
    expect(Object.keys(FullReintersectToolkit.tools)).not.toContain("GetRecentActivity");
    expect(Object.keys(AgentOnlyReintersectToolkit.tools)).not.toContain("GetRecentActivity");
  });

  it("annotates GetRecentActivity as a read-only, idempotent lookup", () => {
    const { annotations } = GetRecentActivity;
    const annotation = <A, I>(tag: Context.Tag<I, A>) =>
      Option.getOrNull(Context.getOption(annotations, tag));

    expect(annotation(Tool.Title)).toBe("Get Recent Activity");
    expect(annotation(Tool.Readonly)).toBe(true);
    expect(annotation(Tool.Destructive)).toBe(false);
    expect(annotation(Tool.Idempotent)).toBe(true);
    expect(annotation(Tool.OpenWorld)).toBe(false);
  });

  it.effect("annotates the outcome tools as non-destructive writes", () =>
    Effect.gen(function* () {
      const tools = yield* toolset;

      expect(tools.TaskComplete.metadata).toStrictEqual({
        title: "Task Complete",
        annotations: { readOnly: false, destructive: false, idempotent: true, openWorld: false },
      });
      expect(tools.TaskFailed.metadata).toStrictEqual({
        title: "Task Failed",
        annotations: { readOnly: false, destructive: false, idempotent: true, openWorld: false },
      });
    }),
  );

  it.effect("acknowledges every call without touching a service", () =>
    Effect.gen(function* () {
      expect(yield* TaskCompleteLive()).toStrictEqual({ acknowledged: true });
      expect(yield* TaskFailedLive()).toStrictEqual({ acknowledged: true });
      expect(yield* ReportProgressLive()).toStrictEqual({ acknowledged: true });
    }),
  );

  it("trims the sentence and rejects an empty one", () => {
    const decode = Schema.decodeUnknownSync(SentenceText);

    expect(decode("  Filed three Linear issues.  ")).toBe("Filed three Linear issues.");
    expect(() => decode("   ")).toThrow();
  });
});
