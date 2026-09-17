import { Tool } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { InvocationStatus, toolInvocationMeta } from "./annotations";

const Annotated = Tool.make("Annotated", {
  description: "A tool with invocation status.",
  success: Schema.Struct({ ok: Schema.Boolean }),
}).annotate(InvocationStatus, { invoking: "Annotating", invoked: "Annotated" });

const Bare = Tool.make("Bare", {
  description: "A tool without invocation status.",
  success: Schema.Struct({ ok: Schema.Boolean }),
});

describe("toolInvocationMeta", () => {
  it("maps the invocation status onto the OpenAI tool metadata keys", () => {
    expect(toolInvocationMeta(Annotated)).toEqual({
      "openai/toolInvocation/invoking": "Annotating",
      "openai/toolInvocation/invoked": "Annotated",
    });
  });

  it("leaves the metadata unset without an annotation", () => {
    expect(toolInvocationMeta(Bare)).toBeUndefined();
  });
});
