import type { SlackInnerMessage } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { classifyEvent, InboundEvent } from "#connect/slack/event";

const CHANNEL_ID = "C123";
const PARENT_TS = "1790000000.000100";

const origin = {
  channelId: CHANNEL_ID,
  installation: { id: "installation", botUserId: "UBOT", externalWorkspaceName: "Acme" },
};

const changed = (message: SlackInnerMessage) =>
  classifyEvent(
    {
      type: "message",
      subtype: "message_changed",
      channel: CHANNEL_ID,
      ts: "1790000300.000100",
      message,
    },
    origin,
  );

describe("classifyEvent", () => {
  it("reads the tombstone Slack leaves on a deleted thread parent as a delete that keeps the thread", () => {
    const inbound = changed({
      ts: PARENT_TS,
      user: "USLACKBOT",
      subtype: "tombstone",
      text: "This message was deleted.",
      thread_ts: PARENT_TS,
    });

    expect(inbound).toEqual(InboundEvent.Deleted({ ts: PARENT_TS, threadKept: true }));
  });

  it("reads a message Slack reports as deleted as a delete that keeps nothing", () => {
    const inbound = classifyEvent(
      {
        type: "message",
        subtype: "message_deleted",
        channel: CHANNEL_ID,
        ts: "1790000300.000100",
        deleted_ts: PARENT_TS,
      },
      origin,
    );

    expect(inbound).toEqual(InboundEvent.Deleted({ ts: PARENT_TS, threadKept: false }));
  });

  it("still reads an ordinary change as an edit", () => {
    const inbound = changed({
      ts: PARENT_TS,
      user: "U1",
      text: "Shipping on Friday.",
      edited: { user: "U1", ts: "1790000300.000100" },
    });

    expect(inbound).toMatchObject({ _tag: "Edited", message: { ts: PARENT_TS } });
  });

  it("keeps ignoring a change to a message kind that is not mirrored", () => {
    const inbound = changed({ ts: PARENT_TS, user: "U1", subtype: "channel_topic", text: "" });

    expect(inbound).toEqual(InboundEvent.Ignored({ reason: "unsupported_subtype" }));
  });
});
