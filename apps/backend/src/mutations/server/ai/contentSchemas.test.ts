import { describe, expect, it } from "@effect/vitest";
import { documentNode, makePollNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { Schema } from "effect";
import { AgentUserContentSchema, AttachableUserContentSchema } from "./contentSchemas";

describe("agent user content", () => {
  it.each([AgentUserContentSchema, AttachableUserContentSchema])(
    "rejects live polls but accepts ordinary text",
    (schema) => {
      const poll = documentNode([
        makePollNode({
          id: "poll",
          question: "When?",
          options: [
            { id: "a", label: "Monday" },
            { id: "b", label: "Tuesday" },
          ],
          allowMultiple: false,
          closesAt: null,
          published: false,
        }),
      ]);
      expect(Schema.is(schema)(poll)).toBe(false);
      expect(
        Schema.is(schema)({ ...poll.content?.[0], content: textDocument("forged root").content }),
      ).toBe(false);
      expect(Schema.is(schema)(textDocument("Read the conversation poll"))).toBe(true);
    },
  );
});
