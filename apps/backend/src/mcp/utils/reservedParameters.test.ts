import { Tool } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Option, Schema } from "effect";
import { ensureNoReservedContextParameter } from "#mcp/utils/reservedParameters";

const ContextTool = Tool.make("ContextTool", {
  description: "Declares the reserved analytics parameter",
  parameters: { context: Schema.String },
});

const PlainTool = Tool.make("PlainTool", {
  description: "Declares an ordinary parameter",
  parameters: { query: Schema.String },
});

const BareTool = Tool.make("BareTool", { description: "Declares no parameters" });

describe("ensureNoReservedContextParameter", () => {
  it.effect("dies naming every tool that declares a context parameter", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(ensureNoReservedContextParameter([ContextTool, PlainTool]));
      const rendered = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "";

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
      expect(rendered).toContain("ContextTool");
      expect(rendered).toContain("reserved MCP tool parameter");
      expect(rendered).not.toContain("PlainTool");
    }),
  );

  it.effect("admits tools without the reserved parameter", () =>
    Effect.gen(function* () {
      const skipped = yield* ensureNoReservedContextParameter([PlainTool, BareTool]);

      expect(Option.isNone(skipped)).toBe(true);
    }),
  );
});
