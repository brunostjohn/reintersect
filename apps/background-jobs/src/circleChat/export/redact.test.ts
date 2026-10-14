import { describe, expect, it } from "@effect/vitest";
import { DELETED, redactIds, redactJson, redactPayloads, redactText } from "./redact.ts";

const GONE_ID = "ckq3l9z0x0000deletedmsg01";

const LIVE_ID = "ckq3l9z0x0000livemessage1";

const gone = new Set([GONE_ID]);

describe("structuring export redaction", () => {
  it("replaces a deleted message record and every mention of its id", () => {
    expect(
      redactJson(gone, {
        messages: [
          { id: GONE_ID, text: "my salary is in the doc" },
          { id: LIVE_ID, text: "thanks", replyToId: GONE_ID },
        ],
        labels: [{ messageId: GONE_ID, label: "c1" }],
        rendered: `[${GONE_ID}] my salary is in the doc`,
        byMessage: { [GONE_ID]: 0.9, [LIVE_ID]: 0.2 },
      }),
    ).toEqual({
      messages: [{ id: DELETED }, { id: LIVE_ID, text: "thanks", replyToId: DELETED }],
      labels: [{ id: DELETED }],
      rendered: DELETED,
      byMessage: { [LIVE_ID]: 0.2 },
    });
  });

  it("keeps text and ids that mention nothing deleted", () => {
    expect(redactText(gone, "ship it on Friday")).toBe("ship it on Friday");
    expect(redactIds(gone, [LIVE_ID, GONE_ID])).toEqual([LIVE_ID, DELETED]);
  });

  it("withholds the payloads of a row that read a deleted message it cannot locate", () => {
    expect(
      redactPayloads({
        payloads: { input: { line: { author: "Person 1", text: "deleted words" } }, output: {} },
        declared: [GONE_ID],
        gone,
      }),
    ).toEqual({ withheld: true, payloads: { input: null, output: null } });
  });

  it("redacts in place when the deleted message is a located record", () => {
    expect(
      redactPayloads({
        payloads: { input: { stream: [{ id: GONE_ID, text: "gone" }] }, output: { chosen: "c1" } },
        declared: [GONE_ID, LIVE_ID],
        gone,
      }),
    ).toEqual({
      withheld: false,
      payloads: { input: { stream: [{ id: DELETED }] }, output: { chosen: "c1" } },
    });
  });
});
