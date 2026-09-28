import type { SlackExportMessage } from "#schema";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { botTimelineSignal, selectBotTimeline } from "./botTimeline.ts";
import { FOLD_BOT_REPLY_CAP } from "./content.ts";

const bot = (fields: Partial<SlackExportMessage>): SlackExportMessage => ({
  ts: "1760000000.000100",
  subtype: "bot_message",
  bot_id: "B1",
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
    expect(botTimelineSignal(bot({ bot_profile: { name }, text: "hello" }))).toBe("timeline");
  });

  it("falls back to the username when there is no bot profile", () => {
    expect(botTimelineSignal(bot({ username: "sentry", text: "hello" }))).toBe("timeline");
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
    expect(botTimelineSignal(bot({ bot_profile: { name: "Acme Hook" }, text }))).toBe("timeline");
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
    expect(botTimelineSignal(bot({ bot_profile: { name }, text: "incident resolved" }))).toBe(
      "noise",
    );
  });

  it("drops everything else", () => {
    expect(botTimelineSignal(bot({ bot_profile: { name: "Cargo bot" }, text: "Lunch?" }))).toBe(
      "noise",
    );
    expect(botTimelineSignal(bot({ text: "Good morning" }))).toBe("noise");
  });
});

describe("selectBotTimeline", () => {
  const at = (seconds: number, text: string) =>
    bot({ ts: `${1_760_000_000 + seconds}.000000`, text, bot_profile: { name: "Acme" } });

  it("keeps timeline messages in ts order", () => {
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

  it("over the cap keeps state changes first, then the earliest, in ts order", () => {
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

  it("defaults to the fold bot reply cap", () => {
    const many = Array.makeBy(FOLD_BOT_REPLY_CAP + 20, (index) => at(index, "incident update"));

    expect(selectBotTimeline(many)).toHaveLength(FOLD_BOT_REPLY_CAP);
    expect(selectBotTimeline(many)[0]?.ts).toBe(many[0]?.ts);
  });
});
