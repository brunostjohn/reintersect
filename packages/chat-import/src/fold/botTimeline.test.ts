import type { FoldBotMessage } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { botTimelineSignal, selectBotTimeline } from "./botTimeline.ts";
import { FOLD_BOT_REPLY_CAP } from "./content.ts";

const bot = (fields: Partial<FoldBotMessage>): FoldBotMessage => ({
  sourceMessageId: "1760000000.000100",
  createdAtMs: 1_760_000_000_000,
  botName: "",
  text: "",
  ...fields,
});

describe("botTimelineSignal", () => {
  it.each([
    "PagerDuty",
    "Datadog Alerts",
    "incident.io",
    "New Relic",
    "Better Stack",
    "Argo CD",
    "GitHub Actions",
    "Azure Monitor",
  ])("keeps %s by name", (name) => {
    expect(botTimelineSignal(bot({ botName: name, text: "hello" }))).toBe("timeline");
  });

  it.each([
    "Checkout alert triggered",
    "Service recovered",
    "Build deployed to production",
    "Release rolled back",
    "SEV2 declared",
    "API degraded",
    "Status page updated",
    "New incident opened",
  ])("keeps unknown bots whose text reads %s", (text) => {
    expect(botTimelineSignal(bot({ botName: "Acme Hook", text }))).toBe("timeline");
  });

  it.each([
    "Giphy",
    "Polly",
    "Standuply",
    "Geekbot",
    "Donut",
    "Birthdaybot",
    "Karma",
    "Workflow Builder",
  ])("drops the chatty %s bot even when it talks about incidents", (name) => {
    expect(botTimelineSignal(bot({ botName: name, text: "incident resolved" }))).toBe("noise");
  });

  it("drops everything else", () => {
    expect(botTimelineSignal(bot({ botName: "Cargo bot", text: "Lunch?" }))).toBe("noise");
    expect(botTimelineSignal(bot({ text: "Good morning" }))).toBe("noise");
  });
});

describe("selectBotTimeline", () => {
  const at = (seconds: number, text: string) =>
    bot({
      sourceMessageId: `${1_760_000_000 + seconds}.000000`,
      createdAtMs: (1_760_000_000 + seconds) * 1000,
      text,
      botName: "Acme",
    });

  it("keeps timeline messages in time order", () => {
    const selected = selectBotTimeline([
      at(3, "incident resolved"),
      at(1, "hi"),
      at(2, "incident opened"),
    ]);

    expect(selected.map((message) => message.text)).toEqual([
      "incident opened",
      "incident resolved",
    ]);
  });

  it("over the cap keeps state changes first, then the earliest, in time order", () => {
    const selected = selectBotTimeline(
      [
        at(1, "incident a"),
        at(2, "incident b"),
        at(3, "incident c"),
        at(4, "alert triggered"),
        at(5, "alert resolved"),
      ],
      3,
    );

    expect(selected.map((message) => message.text)).toEqual([
      "incident a",
      "alert triggered",
      "alert resolved",
    ]);
  });

  it("breaks a time tie by message id", () => {
    const selected = selectBotTimeline([
      bot({ sourceMessageId: "b", text: "incident b" }),
      bot({ sourceMessageId: "a", text: "incident a" }),
    ]);

    expect(selected.map((message) => message.sourceMessageId)).toEqual(["a", "b"]);
  });

  it("defaults to the fold bot reply cap", () => {
    const many = Array.makeBy(FOLD_BOT_REPLY_CAP + 20, (index) => at(index, "incident update"));

    expect(selectBotTimeline(many)).toHaveLength(FOLD_BOT_REPLY_CAP);
    expect(selectBotTimeline(many)[0]?.sourceMessageId).toBe(many[0]?.sourceMessageId);
  });
});
