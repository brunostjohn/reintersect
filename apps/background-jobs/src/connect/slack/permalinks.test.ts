import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { slackPermalink } from "#connect/slack/permalinks";

describe("slackPermalink", () => {
  it("links a top-level message by its ts without the dot", () => {
    expect(
      slackPermalink({
        domain: "acme",
        channelId: "C07ACME42",
        ts: "1790870400.000100",
        threadTs: Option.some("1790870400.000100"),
      }),
    ).toBe("https://acme.slack.com/archives/C07ACME42/p1790870400000100");
  });

  it("opens a threaded reply inside its thread", () => {
    expect(
      slackPermalink({
        domain: "acme",
        channelId: "C07ACME42",
        ts: "1790870500.000200",
        threadTs: Option.some("1790870400.000100"),
      }),
    ).toBe(
      "https://acme.slack.com/archives/C07ACME42/p1790870500000200?thread_ts=1790870400.000100&cid=C07ACME42",
    );
  });
});
