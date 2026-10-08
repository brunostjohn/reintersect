import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import {
  agentReplyContent,
  decisionContent,
  embedContent,
  postContent,
} from "./richContentFixtures";

describe("native rich-content fixtures", () => {
  it("matches the canonical post, comment and decision dialects", () => {
    const postSchema = getSchema(getBaseExtensions({ type: "posts" }));
    const commentSchema = getSchema(getBaseExtensions({ type: "comments" }));
    const decisionSchema = getSchema(getBaseExtensions({ type: "decisions" }));

    expect(postSchema.nodeFromJSON(postContent).check()).toBeUndefined();
    expect(postSchema.nodeFromJSON(embedContent).check()).toBeUndefined();
    expect(commentSchema.nodeFromJSON(agentReplyContent).check()).toBeUndefined();
    expect(decisionSchema.nodeFromJSON(decisionContent).check()).toBeUndefined();
  });
});
