import type { InboundMessage } from "#connect/slack/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { convertInbound } from "#connect/slack/content";
import { ConnectApplyRowTerminalError } from "#connect/types";

const MESSAGE: InboundMessage = {
  ts: "1790000000.000100",
  threadTs: Option.none(),
  user: "U1",
  text: "Shipping on Thursday.",
  blocks: [],
  fileIds: [],
  createdAt: new Date("2026-09-28T11:00:00.000Z"),
};

const convert = (message: InboundMessage) =>
  convertInbound({ message, people: new Map(), channel: { id: "C123", name: "launch" } });

describe("convertInbound", () => {
  it.effect("converts a Slack message into document nodes and plain text", () =>
    Effect.gen(function* () {
      const converted = yield* convert(MESSAGE);

      expect(converted.plainText).toBe("Shipping on Thursday.");
      expect(converted.body).not.toEqual([]);
    }),
  );

  it.effect("fails the row instead of dying when the message cannot be decoded", () =>
    Effect.gen(function* () {
      const undecodable = { ...MESSAGE, ts: 42 } as unknown as InboundMessage;

      const error = yield* Effect.flip(convert(undecodable));

      expect(error).toEqual(new ConnectApplyRowTerminalError({ code: "invalid_slack_message" }));
    }),
  );
});
