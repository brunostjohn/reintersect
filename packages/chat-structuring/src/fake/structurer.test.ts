import { Array, Option, Order } from "effect";
import { describe, expect, it } from "vitest";
import { CORPUS, corpusById } from "#corpus/index";
import { goldLabels, scriptDurationMs, scriptMessages } from "#script/index";
import { isAck } from "./placement.ts";
import { fakeStructure, labelsAt } from "./structurer.ts";
import { RECHECK_DELAY_MS } from "./timing.ts";

const LAUNCH = Option.getOrThrow(corpusById("launch-week-tangle"));

const RUN = Option.getOrThrow(corpusById("run-to-done"));

const eventsFor = (messageId: string) =>
  Array.filter(
    fakeStructure(LAUNCH, 1),
    (event) => "messageId" in event && event.messageId === messageId,
  );

describe("fakeStructure", () => {
  it("is deterministic for a seed and time-ordered", () => {
    const events = fakeStructure(LAUNCH, 1);

    expect(events).toEqual(fakeStructure(LAUNCH, 1));
    expect(events).not.toEqual(fakeStructure(LAUNCH, 2));
    const times = Array.map(events, ({ atMs }) => atMs);

    expect(times).toEqual(Array.sort(times, Order.number));
  });

  it("files ordinary messages within about a second and a half", () => {
    const [filed] = eventsFor("m03");

    expect(filed).toMatchObject({ kind: "filed", conversation: "hero-copy", pass: "place" });
    expect(filed.atMs - 5100).toBeGreaterThanOrEqual(900);
    expect(filed.atMs - 5100).toBeLessThanOrEqual(1500);
  });

  it("emits small talk as its own event", () => {
    expect(eventsFor("m01")).toMatchObject([{ kind: "smalltalk", pass: "place" }]);
  });

  it("holds hard messages and acks for the batch pass", () => {
    const [ack] = eventsFor("m07");

    expect(ack).toMatchObject({ kind: "filed", conversation: "hero-copy", pass: "batch" });
    expect(ack.atMs - 14_900).toBeGreaterThanOrEqual(22_500);
  });

  it("files a scripted mistake wrongly, then moves it on recheck", () => {
    const [wrong, moved] = eventsFor("m24");

    expect(wrong).toMatchObject({ kind: "filed", conversation: "invite-spam", provisional: true });
    expect(moved).toMatchObject({ kind: "moved", from: "invite-spam", to: "demo-cut" });
    expect(moved.atMs - 51_200).toBeGreaterThanOrEqual(RECHECK_DELAY_MS * 0.75);
  });

  it("leaves a person-fixed mistake for the person", () => {
    expect(eventsFor("m33")).toMatchObject([{ kind: "filed", conversation: "team-price" }]);
  });

  it("opens each conversation once, before its first filing, and titles it after the second", () => {
    const events = fakeStructure(LAUNCH, 1);
    const opened = Array.filter(events, (event) => event.kind === "opened");
    const titled = Array.filter(events, (event) => event.kind === "titled");

    expect(
      Array.map(opened, (event) => event.kind === "opened" && event.conversation).sort(),
    ).toEqual(["demo-cut", "hero-copy", "invite-spam", "launch-slot", "team-price"]);
    expect(titled).toContainEqual(
      expect.objectContaining({
        conversation: "team-price",
        title: "Team plan price: 12 or 15 a seat",
      }),
    );
  });

  it("ends with gold labels except where a person must fix it", () => {
    const labels = labelsAt(
      fakeStructure(LAUNCH, 3),
      scriptDurationMs(LAUNCH) + RECHECK_DELAY_MS * 2,
    );
    const gold = goldLabels(LAUNCH);
    const wrong = Array.filter(scriptMessages(LAUNCH), ({ id }) => labels.get(id) !== gold.get(id));

    expect(Array.map(wrong, ({ id }) => id)).toEqual(["m33"]);
  });

  it("replays statuses, Agreed and run cards from the script", () => {
    const events = fakeStructure(RUN, 1);
    const kinds = (kind: string) => Array.filter(events, (event) => event.kind === kind);

    expect(kinds("status")).toHaveLength(RUN.expectations.status.length);
    expect(kinds("line")).toHaveLength(RUN.expectations.status.length);
    expect(kinds("agreed")).toHaveLength(RUN.expectations.agreed.length);
    expect(Array.map(kinds("runCard"), (event) => event.kind === "runCard" && event.state)).toEqual(
      ["started", "succeeded", "started", "succeeded"],
    );
  });

  it("never lands an Agreed before its conversation's Agreed status", () => {
    for (const script of CORPUS) {
      const events = fakeStructure(script, 9);
      const early = Array.filter(
        events,
        (agreed) =>
          agreed.kind === "agreed" &&
          !Array.some(
            events,
            (status) =>
              status.kind === "status" &&
              status.phase === "agreed" &&
              status.conversation === agreed.conversation &&
              status.atMs <= agreed.atMs,
          ),
      );

      expect(early).toEqual([]);
    }
  });

  it("works for every corpus script", () => {
    for (const script of CORPUS) {
      const labels = labelsAt(fakeStructure(script, 9), Number.POSITIVE_INFINITY);

      expect(labels.size).toBe(scriptMessages(script).length);
    }
  });
});

describe("isAck", () => {
  it.each(["yep", "+1", "on it", "👍", "works for me"])("treats %s as an ack", (text) => {
    expect(isAck(text)).toBe(true);
  });

  it.each(["did we land on 12 or 15 a seat for team?", "15 feels right to me too"])(
    "treats %s as a real message",
    (text) => {
      expect(isAck(text)).toBe(false);
    },
  );
});
