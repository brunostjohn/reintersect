import type { InboundMessage } from "#connect/slack/types";
import { describe, expect, it } from "@effect/vitest";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Effect, Option } from "effect";
import { convertInbound, slackStandIn } from "#connect/slack/content";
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

  it.effect("finds nothing to show in a message made only of Block Kit sections", () =>
    Effect.gen(function* () {
      const converted = yield* convert({
        ...MESSAGE,
        text: "",
        blocks: [{ type: "section", text: { type: "mrkdwn", text: "*Deploy finished*" } }],
      });

      expect(converted.body).toEqual([]);
      expect(converted.plainText).toBe("");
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

describe("slackStandIn", () => {
  const href = "https://acme.slack.com/archives/C123/p1790000000000100";

  it("says the message cannot be shown and links it in Slack", () => {
    expect(slackStandIn(Option.some(href))).toEqual(
      paragraphNode([
        textNode("A Slack message Reintersect can't show. "),
        textNode("Open it in Slack.", [{ type: "link", attrs: { href } }]),
      ]),
    );
  });

  it("drops the link, not the line, when the workspace's Slack address is unknown", () => {
    expect(slackStandIn(Option.none())).toEqual(
      paragraphNode([textNode("A Slack message Reintersect can't show.")]),
    );
  });
});
