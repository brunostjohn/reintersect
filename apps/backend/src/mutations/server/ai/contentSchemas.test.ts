import { describe, expect, it } from "@effect/vitest";
import {
  documentNode,
  makeIntegrationBlockNode,
  makePollNode,
  textDocument,
} from "@reintersect/tiptap/isomorphic";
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

  it.each([AgentUserContentSchema, AttachableUserContentSchema])(
    "rejects app blocks, which only live in posts, replies and direct messages",
    (schema) => {
      const block = documentNode([
        makeIntegrationBlockNode({
          blockId: "block1",
          appId: "app1",
          blockType: "deploy",
          title: "Deploy",
          summary: "Production deploy",
        }),
      ]);

      expect(Schema.is(schema)(block)).toBe(false);
      expect(Schema.is(schema)(block.content?.[0])).toBe(false);
    },
  );
});
