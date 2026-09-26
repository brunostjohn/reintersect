import { describe, expect, it } from "@effect/vitest";
import { durationLabel, relativeTimeLabel } from "./format";

const NOW = new Date("2026-09-25T14:00:00.000Z");

const secondsAgo = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

const hoursAgo = (hours: number) => secondsAgo(hours * 3600);

const daysAgo = (days: number) => hoursAgo(days * 24);

describe("relativeTimeLabel", () => {
  it.each([
    ["59 s ago", secondsAgo(59), "just now"],
    ["60 s ago", secondsAgo(60), "1 min ago"],
    ["59 min ago", secondsAgo(59 * 60), "59 min ago"],
    ["23 h ago", hoursAgo(23), "23 h ago"],
    ["24 h ago", hoursAgo(24), "yesterday"],
    ["47 h ago", hoursAgo(47), "yesterday"],
    ["48 h ago", hoursAgo(48), "2 days ago"],
    ["6 days ago", daysAgo(6), "6 days ago"],
    ["7 days ago", daysAgo(7), "on 18 Sep"],
    ["a different year", new Date("2025-09-12T09:00:00.000Z"), "on 12 Sep 2025"],
    ["30 s ahead", secondsAgo(-30), "just now"],
    ["5 min ahead", secondsAgo(-300), "in 5 min"],
    ["3 h ahead", hoursAgo(-3), "in 3 h"],
    ["30 h ahead", hoursAgo(-30), "tomorrow"],
    ["4 days ahead", daysAgo(-4), "in 4 days"],
    ["7 days ahead", daysAgo(-7), "on 2 Oct"],
    ["next year", new Date("2027-01-04T09:00:00.000Z"), "on 4 Jan 2027"],
  ])("labels %s", (_, date, label) => {
    expect(relativeTimeLabel(date, NOW)).toBe(label);
  });
});

describe("durationLabel", () => {
  it.each([
    [0, "under a minute"],
    [59_999, "under a minute"],
    [60_000, "1 min"],
    [4 * 60_000 + 12_000, "4 min"],
    [59 * 60_000 + 59_000, "59 min"],
    [3_600_000, "1 h"],
    [3_600_000 + 12 * 60_000, "1 h 12 min"],
    [26 * 3_600_000 + 5 * 60_000, "26 h 5 min"],
  ])("labels %i ms", (ms, label) => {
    expect(durationLabel(ms)).toBe(label);
  });
});
