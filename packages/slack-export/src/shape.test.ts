import type { SlackExportMessage } from "./schema.ts";
import { describe, expect, it } from "@effect/vitest";
import { slackShapeMessages } from "./shape.ts";

const message = (fields: Partial<SlackExportMessage> & Pick<SlackExportMessage, "ts">) => ({
  type: "message",
  user: "U_ADA",
  text: "hello",
  ...fields,
});

describe("slackShapeMessages", () => {
  it("maps people's messages and marks thread replies and broadcasts as replies", () => {
    expect(
      slackShapeMessages([
        message({ ts: "1700000000.000100", text: "Launch is on Friday", reply_count: 2 }),
        message({ ts: "1700000060.000200", thread_ts: "1700000000.000100", user: "U_GRACE" }),
        message({
          ts: "1700000120.000300",
          thread_ts: "1700000000.000100",
          subtype: "thread_broadcast",
          user: "U_LINUS",
        }),
        message({ ts: "1700000180.000400", text: "" }),
      ]),
    ).toStrictEqual([
      { authorId: "U_ADA", atMs: 1_700_000_000_000, isReply: false, chars: 19 },
      { authorId: "U_GRACE", atMs: 1_700_000_060_000, isReply: true, chars: 5 },
      { authorId: "U_LINUS", atMs: 1_700_000_120_000, isReply: true, chars: 5 },
      { authorId: "U_ADA", atMs: 1_700_000_180_000, isReply: false, chars: 0 },
    ]);
  });

  it("leaves out bots, Slackbot, joins and hidden messages", () => {
    expect(
      slackShapeMessages([
        message({ ts: "1700000000.000100", bot_id: "B1" }),
        message({ ts: "1700000001.000100", subtype: "bot_message", user: undefined }),
        message({ ts: "1700000002.000100", user: "USLACKBOT" }),
        message({ ts: "1700000003.000100", subtype: "channel_join" }),
        message({ ts: "1700000004.000100", hidden: true }),
      ]),
    ).toStrictEqual([]);
  });
});
