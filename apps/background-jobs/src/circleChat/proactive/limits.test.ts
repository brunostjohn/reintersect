import type { ProactiveCard, SpokenEntry } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { HashSet, Option } from "effect";
import { proactiveCandidateKey } from "./candidate.ts";
import { circleLimitReason, rateLimitReason, reopensKey, sameTopicKey } from "./limits.ts";
import { stuckLoop } from "./stuck.ts";

const NOW = Date.parse("2026-10-10T12:00:00.000Z");

const HOUR = 60 * 60_000;

const DAY = 24 * HOUR;

const spoken = (hoursAgo: number, postId = "post-other"): SpokenEntry => ({
  proactiveCase: "answerable",
  postId,
  atMs: NOW - hoursAgo * HOUR,
});

const limit = (
  ledger: ReadonlyArray<SpokenEntry>,
  proactiveCase: SpokenEntry["proactiveCase"] = "stuck",
) => circleLimitReason({ ledger, proactiveCase, postId: "post-1", nowMs: NOW });

describe("circleLimitReason", () => {
  it("lets the first message of the day through", () => {
    expect(limit([])).toEqual(Option.none());
  });

  it("allows at most three messages per circle in a day", () => {
    expect(limit([spoken(2), spoken(5), spoken(9)])).toEqual(Option.some("daily_cap"));
    expect(limit([spoken(2), spoken(5), spoken(25)])).toEqual(Option.none());
  });

  it("keeps messages at least an hour apart", () => {
    expect(limit([spoken(0.5)])).toEqual(Option.some("too_soon"));
    expect(limit([spoken(1.5)])).toEqual(Option.none());
  });

  it("speaks once per case per conversation per seven days", () => {
    expect(limit([spoken(6 * 24, "post-1")], "answerable")).toEqual(Option.some("case_cooldown"));
    expect(limit([spoken(6 * 24, "post-1")], "stuck")).toEqual(Option.none());
    expect(limit([spoken(8 * 24, "post-1")], "answerable")).toEqual(Option.none());
  });
});

describe("rateLimitReason", () => {
  it("never repeats a Decision or a same-topic pair, whichever circle spoke first", () => {
    const pair = sameTopicKey("post-b", "post-a");

    expect(pair).toBe(sameTopicKey("post-a", "post-b"));
    expect(
      rateLimitReason({
        ledger: [],
        proactiveCase: "same_topic",
        postId: "post-a",
        nowMs: NOW,
        keys: [pair],
        spokenKeys: HashSet.make(pair),
      }),
    ).toEqual(Option.some("already_spoken"));
    expect(
      rateLimitReason({
        ledger: [],
        proactiveCase: "reopens",
        postId: "post-a",
        nowMs: NOW,
        keys: [reopensKey("decision-1")],
        spokenKeys: HashSet.make(reopensKey("decision-2")),
      }),
    ).toEqual(Option.none());
  });
});

describe("proactiveCandidateKey", () => {
  it("keys message cases by message and conversation cases by day", () => {
    expect(
      proactiveCandidateKey({ _tag: "answerable", postId: "post-1", messageId: "m-1" }, NOW),
    ).toBe("answerable-post-1-m-1");
    expect(proactiveCandidateKey({ _tag: "stuck", postId: "post-1" }, NOW)).toBe(
      "stuck-post-1-2026-10-10",
    );
    expect(proactiveCandidateKey({ _tag: "same_topic", postId: "post-1" }, NOW + DAY)).toBe(
      "same_topic-post-1-2026-10-11",
    );
  });
});

const card = (overrides: Partial<ProactiveCard>): ProactiveCard => ({
  postId: "post-1",
  teamId: "team-1",
  titleText: "Pricing page",
  phase: "agreed",
  phaseChangedAtMs: NOW - 3 * DAY,
  lastMessageAtMs: NOW - 2 * DAY,
  revision: 3,
  decided: false,
  agreedMessageId: "m-agreed",
  agreedAtMs: NOW - 3 * DAY,
  ...overrides,
});

describe("stuckLoop", () => {
  it("flags an Agreed conversation nobody turned into a Decision", () => {
    expect(stuckLoop({ card: card({}), waitingSinceMs: Option.none(), nowMs: NOW })).toEqual(
      Option.some("agreed"),
    );
    expect(
      stuckLoop({ card: card({ decided: true }), waitingSinceMs: Option.none(), nowMs: NOW }),
    ).toEqual(Option.none());
  });

  it("measures an Agreed loop from its agreement, across a Waiting on round trip", () => {
    const returned = { phaseChangedAtMs: NOW - 1.5 * DAY, lastMessageAtMs: NOW - 1.5 * DAY };

    expect(stuckLoop({ card: card(returned), waitingSinceMs: Option.none(), nowMs: NOW })).toEqual(
      Option.some("agreed"),
    );
    expect(
      stuckLoop({
        card: card({ ...returned, agreedAtMs: NOW - 1.5 * DAY }),
        waitingSinceMs: Option.none(),
        nowMs: NOW,
      }),
    ).toEqual(Option.none());
  });

  it("lets a Waiting on in an Agreed conversation run its own two days", () => {
    const waiting = card({ phase: "waiting" });

    expect(
      stuckLoop({ card: waiting, waitingSinceMs: Option.some(NOW - 1.5 * DAY), nowMs: NOW }),
    ).toEqual(Option.none());
    expect(
      stuckLoop({ card: waiting, waitingSinceMs: Option.some(NOW - 3 * DAY), nowMs: NOW }),
    ).toEqual(Option.some("waiting"));
  });

  it("flags a wait that has gone quiet for days", () => {
    expect(
      stuckLoop({
        card: card({ phase: "waiting" }),
        waitingSinceMs: Option.some(NOW - 3 * DAY),
        nowMs: NOW,
      }),
    ).toEqual(Option.some("waiting"));
    expect(
      stuckLoop({
        card: card({ phase: "waiting" }),
        waitingSinceMs: Option.some(NOW - HOUR),
        nowMs: NOW,
      }),
    ).toEqual(Option.none());
  });

  it("leaves a conversation that is still moving alone", () => {
    expect(
      stuckLoop({
        card: card({ lastMessageAtMs: NOW - HOUR }),
        waitingSinceMs: Option.none(),
        nowMs: NOW,
      }),
    ).toEqual(Option.none());
  });
});
