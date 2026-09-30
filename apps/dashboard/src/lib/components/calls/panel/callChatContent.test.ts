import { describe, expect, it } from "vitest";
import { withoutMentions } from "./callChatContent";

describe("withoutMentions", () => {
  it("turns mention nodes into plain text for viewers without Zero", () => {
    const document = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Thanks " },
            { type: "mention", attrs: { id: "m1", text: "Ada Lovelace", itemType: "person" } },
            { type: "text", text: ", see " },
            { type: "mention", attrs: { id: "p1", text: "Launch plan", itemType: "post" } },
          ],
        },
      ],
    };

    expect(withoutMentions(document)).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Thanks " },
            { type: "text", text: "@Ada Lovelace" },
            { type: "text", text: ", see " },
            { type: "text", text: "Launch plan" },
          ],
        },
      ],
    });
  });
});
