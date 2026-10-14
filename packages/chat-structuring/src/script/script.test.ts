import { Array, Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import { buildScript, type ChatScriptSource } from "./define.ts";
import { DEFAULT_GAP_MODEL, empiricalGapModel, sampleGapMs } from "./gaps.ts";
import { createPrng } from "./prng.ts";
import { chatMessagesAt } from "./stream.ts";
import { eventsUntil, goldLabels, scriptDurationMs, timestampAt } from "./timeline.ts";
import { scriptIssues } from "./validation.ts";

const SOURCE: ChatScriptSource = {
  id: "tiny",
  title: "Tiny",
  description: "Two conversations and a reaction.",
  startAt: "2026-10-05T09:00:00.000Z",
  circles: [{ id: "launch", name: "Launch", source: "slack" }],
  people: [
    { id: "ada", name: "Ada", kind: "member" },
    { id: "kai", name: "Kai", kind: "member" },
  ],
  conversations: [
    { key: "pricing", circleId: "launch", title: "Team plan price" },
    { key: "spam", circleId: "launch", title: "Invites in spam" },
  ],
  transcript: `
m1 0:00 ada pricing | 12 or 15 a seat?
m2 0:04 kai spam | invites are going to spam
m3 0:06 kai pricing reply=m1 | 15
m4 0:08 ada smalltalk | coffee?
`,
  events: [
    { kind: "reaction", atMs: 7000, messageId: "m3", actorId: "ada", emoji: "👍" },
    { kind: "reaction", atMs: 7500, messageId: "m3", actorId: "kai", emoji: "👍" },
    { kind: "edit", atMs: 9000, messageId: "m2", text: "invite emails are going to spam" },
    { kind: "delete", atMs: 10_000, messageId: "m4" },
  ],
  expectations: { status: [], agreed: [], proactive: [] },
  mistakes: [],
};

const SCRIPT = Either.getOrThrow(buildScript(SOURCE));

describe("buildScript", () => {
  it("merges the transcript with events in time order", () => {
    expect(Array.map(SCRIPT.events, ({ kind, atMs }) => [kind, atMs])).toEqual([
      ["message", 0],
      ["message", 4000],
      ["message", 6000],
      ["reaction", 7000],
      ["reaction", 7500],
      ["message", 8000],
      ["edit", 9000],
      ["delete", 10_000],
    ]);
  });

  it("reports every structural problem", () => {
    const broken = buildScript({
      ...SOURCE,
      conversations: [
        ...SOURCE.conversations,
        { key: "empty", circleId: "launch", title: "Nobody" },
      ],
      transcript: `${SOURCE.transcript}m5 0:20 ada nowhere reply=m9 | hi\n`,
      events: [{ kind: "reaction", atMs: 1000, messageId: "m2", actorId: "ada", emoji: "👍" }],
      mistakes: [{ messageId: "m1", assignedTo: "pricing", fixedBy: "person" }],
    });

    expect(
      Either.match(broken, {
        onLeft: (error) =>
          error._tag === "ChatScriptInvalidError" ? error.issues : [error.reason],
        onRight: () => [],
      }),
    ).toEqual([
      "reaction: unknown message m2",
      "message m5: gold nowhere is not a conversation",
      "message m5: reply target must be an earlier message",
      "conversation empty has no messages",
      "mistake m1: matches gold",
      "mistake m1: no person move to gold",
    ]);
  });

  it("finds no issues in a valid script", () => {
    expect(scriptIssues(SCRIPT)).toEqual([]);
  });
});

describe("timeline", () => {
  it("returns events up to a point in time", () => {
    expect(eventsUntil(SCRIPT, 6000)).toHaveLength(3);
    expect(scriptDurationMs(SCRIPT)).toBe(10_000);
    expect(timestampAt(SCRIPT, 61_500)).toBe("2026-10-05T09:01:01.500Z");
  });

  it("maps every message to its gold label", () => {
    expect(goldLabels(SCRIPT)).toEqual(
      new Map([
        ["m1", "pricing"],
        ["m2", "spam"],
        ["m3", "pricing"],
        ["m4", "smalltalk"],
      ]),
    );
  });

  it("projects contract messages with edits, deletes and reactions applied", () => {
    const before = chatMessagesAt(SCRIPT, 8500);
    const after = chatMessagesAt(SCRIPT, 10_000);

    expect(Array.map(before, ({ id }) => id)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(before[2]).toMatchObject({
      id: "m3",
      replyToId: "m1",
      createdAt: "2026-10-05T09:00:06.000Z",
      reactions: [{ emoji: "👍", actorIds: ["ada", "kai"] }],
      source: "slack",
    });
    expect(Array.map(after, ({ id }) => id)).toEqual(["m1", "m2", "m3"]);
    expect(after[1]?.text).toBe("invite emails are going to spam");
    expect(after[1]?.editedAt).toBe("2026-10-05T09:00:09.000Z");
    expect(before[1]?.editedAt).toBeUndefined();
  });
});

describe("gaps", () => {
  it("samples deterministically within the model's bounds", () => {
    const draws = Array.range(1, 50);
    const prngA = createPrng(7);
    const prngB = createPrng(7);
    const a = Array.map(draws, () => sampleGapMs(DEFAULT_GAP_MODEL, prngA));
    const b = Array.map(draws, () => sampleGapMs(DEFAULT_GAP_MODEL, prngB));

    expect(a).toEqual(b);
    expect(
      Array.every(a, (gap) => gap >= DEFAULT_GAP_MODEL.minMs && gap <= DEFAULT_GAP_MODEL.maxMs),
    ).toBe(true);
  });

  it("builds an empirical model from in-conversation gaps", () => {
    expect(empiricalGapModel([SCRIPT])).toEqual(
      Option.some({ kind: "empirical", samplesMs: [6000] }),
    );
  });
});
