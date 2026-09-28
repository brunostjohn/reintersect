import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { SlackExportMessageSchema, SlackExportUserSchema } from "./schema.ts";

const decodeMessage = Schema.decodeUnknownSync(SlackExportMessageSchema, {
  onExcessProperty: "ignore",
});

describe("SlackExportMessageSchema", () => {
  it("decodes unknown block and element types as unsupported", () => {
    const message = decodeMessage({
      ts: "1.0",
      blocks: [
        { type: "section", text: { type: "mrkdwn", text: "hi" } },
        {
          type: "rich_text",
          elements: [
            { type: "rich_text_canvas", elements: [] },
            {
              type: "rich_text_section",
              elements: [
                { type: "text", text: "a" },
                { type: "color", value: "#fff" },
              ],
            },
          ],
        },
      ],
    });

    expect(message.blocks).toEqual([
      { type: "unsupported" },
      {
        type: "rich_text",
        elements: [
          { type: "unsupported" },
          {
            type: "rich_text_section",
            elements: [{ type: "text", text: "a" }, { type: "unsupported" }],
          },
        ],
      },
    ]);
  });

  it("accepts nulls, unknown fields and string date timestamps", () => {
    const message = decodeMessage({
      ts: "1.0",
      user: "U1",
      bot_id: null,
      text: null,
      client_msg_id: "abc",
      team: "T1",
      blocks: [
        {
          type: "rich_text",
          elements: [
            {
              type: "rich_text_section",
              elements: [{ type: "date", timestamp: "1392734382", fallback: "Feb 18" }],
            },
          ],
        },
      ],
    });

    expect(message.bot_id).toBeNull();
    expect(message.blocks?.[0]).toEqual({
      type: "rich_text",
      elements: [
        {
          type: "rich_text_section",
          elements: [{ type: "date", timestamp: 1_392_734_382, fallback: "Feb 18" }],
        },
      ],
    });
  });

  it("rejects a message without a ts", () => {
    expect(() => decodeMessage({ user: "U1", text: "hi" })).toThrow();
  });
});

describe("SlackExportUserSchema", () => {
  it("decodes a sparse user", () => {
    expect(Schema.decodeUnknownSync(SlackExportUserSchema)({ id: "U1", profile: null })).toEqual({
      id: "U1",
      profile: null,
    });
  });
});
