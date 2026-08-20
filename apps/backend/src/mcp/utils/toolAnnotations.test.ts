import { Tool } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { toolAnnotations } from "#mcp/utils/toolAnnotations";

const AnnotatedTool = Tool.make("AnnotatedTool", {
  description: "A fully annotated tool.",
  success: Schema.Struct({ ok: Schema.Boolean }),
})
  .annotate(Tool.Title, "Annotated Tool")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const BareTool = Tool.make("BareTool", {
  description: "A tool without annotations.",
  success: Schema.Struct({ ok: Schema.Boolean }),
});

describe("toolAnnotations", () => {
  it("advertises every hint a tool annotates", () => {
    expect(toolAnnotations(AnnotatedTool)).toMatchObject({
      title: "Annotated Tool",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
  });

  it("falls back to the library defaults for an unannotated tool", () => {
    const annotations = toolAnnotations(BareTool);

    expect(annotations.title).toBeUndefined();
    expect(annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    });
  });
});
