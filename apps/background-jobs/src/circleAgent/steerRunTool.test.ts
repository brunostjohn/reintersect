import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { steerRunOffer } from "./steerRunTool";

const LIVE_RUN = {
  runId: "run-1",
  ownerMemberId: "member-bruno",
  ownerName: "Bruno",
  task: "Stripe webhook retries",
  link: "https://app.reintersect.com/agents/run-1",
};

describe("steerRunOffer", () => {
  it("offers SteerRun on a mention while a run is live in the conversation", () => {
    expect(
      steerRunOffer({
        trigger: "explicit",
        liveRun: Option.some(LIVE_RUN),
        sourceMessageId: Option.some("message-1"),
      }),
    ).toEqual(Option.some({ liveRun: LIVE_RUN, sourceMessageId: "message-1" }));
  });

  it("offers it on a follow-up too", () => {
    expect(
      Option.isSome(
        steerRunOffer({
          trigger: "implicit",
          liveRun: Option.some(LIVE_RUN),
          sourceMessageId: Option.some("message-1"),
        }),
      ),
    ).toBe(true);
  });

  it("offers nothing without a live run", () => {
    expect(
      steerRunOffer({
        trigger: "explicit",
        liveRun: Option.none(),
        sourceMessageId: Option.some("message-1"),
      }),
    ).toEqual(Option.none());
  });

  it("offers nothing when the request is the opening post", () => {
    expect(
      steerRunOffer({
        trigger: "explicit",
        liveRun: Option.some(LIVE_RUN),
        sourceMessageId: Option.none(),
      }),
    ).toEqual(Option.none());
  });

  it.each(["checkBack", "runReport", "proactive", "overlap", "routine", "watch"] as const)(
    "never offers it on a %s turn",
    (trigger) => {
      expect(
        steerRunOffer({
          trigger,
          liveRun: Option.some(LIVE_RUN),
          sourceMessageId: Option.some("message-1"),
        }),
      ).toEqual(Option.none());
    },
  );
});
