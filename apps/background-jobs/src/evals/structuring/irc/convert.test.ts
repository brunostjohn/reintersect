import { Array, Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  convertIrcFile,
  linkComponents,
  minutesWithRollover,
  parseIrcLine,
  parseIrcLinks,
} from "#evals/structuring/irc/convert";

const ASCII = [
  "[23:58] <ada> context line before the window",
  "[23:59] <kai> how do I mount an ntfs drive?",
  "=== theo [~theo@host] has joined #ubuntu",
  "[23:59] <theo> kai: install ntfs-3g first",
  "[00:00] * mira waves",
  "[00:01] <kai> theo, that worked, thanks",
  "[00:01] <mira> anyone know why wifi drops after suspend?",
].join("\n");

const ANNOTATION = ["1 1 -", "1 3 -", "2 2 -", "4 4 -", "3 5 -", "6 6 -"].join("\n");

describe("IRC lines", () => {
  it("reads said, action and system lines", () => {
    expect(parseIrcLine("[23:59] <kai> hello")).toMatchObject({ nick: "kai", text: "hello" });
    expect(parseIrcLine("[00:00] * mira waves")).toMatchObject({
      nick: "mira",
      text: "* mira waves",
    });
    expect(parseIrcLine("=== theo [~theo@host] has joined #ubuntu")).toMatchObject({
      nick: "theo",
      text: "theo [~theo@host] has joined #ubuntu",
    });
  });

  it("keeps time moving forward across midnight and through untimed lines", () => {
    const lines = Array.map(ASCII.split("\n"), parseIrcLine);

    expect(minutesWithRollover(lines)).toEqual([1438, 1439, 1439, 1439, 1440, 1441, 1441]);
  });
});

describe("IRC links", () => {
  it("treats the larger index as the child and joins connected messages", () => {
    const links = parseIrcLinks(ANNOTATION);
    const components = linkComponents(links);

    expect(links[1]).toEqual({ child: 3, parents: [1] });
    expect(components.get(5)).toBe(1);
    expect(components.get(3)).toBe(1);
    expect(components.get(6)).toBe(6);
  });
});

describe("convertIrcFile", () => {
  const converted = convertIrcFile({
    split: "test",
    name: "2005-07-06_14",
    ascii: ASCII,
    annotation: ANNOTATION,
  });

  it("builds a valid ChatScript from the annotated messages only", () => {
    const script = Either.getOrThrow(converted);
    const messages = Array.filter(script.events, ({ kind }) => kind === "message");

    expect(script.id).toBe("irc-test-2005-07-06_14");
    expect(script.startAt).toBe("2005-07-06T23:59:00.000Z");
    expect(Array.map(messages, (event) => (event.kind === "message" ? event.id : ""))).toEqual([
      "l1",
      "l2",
      "l3",
      "l4",
      "l5",
      "l6",
    ]);
  });

  it("labels conversations as connected components and keeps reply addressing as mentions", () => {
    const script = Either.getOrThrow(converted);
    const byId = new Map(
      Array.filterMap(script.events, (event) =>
        event.kind === "message" ? Option.some([event.id, event] as const) : Option.none(),
      ),
    );

    expect(byId.get("l1")?.gold).toBe("c1");
    expect(byId.get("l3")?.gold).toBe("c1");
    expect(byId.get("l5")?.gold).toBe("c1");
    expect(byId.get("l6")?.gold).toBe("c6");
    expect(byId.get("l3")?.mentions).toEqual([byId.get("l1")?.authorId]);
    expect(byId.get("l5")?.mentions).toEqual([byId.get("l3")?.authorId]);
    expect(script.conversations).toHaveLength(4);
  });

  it("spreads messages that share a minute and orders them in time", () => {
    const script = Either.getOrThrow(converted);
    const times = Array.filterMap(script.events, (event) =>
      event.kind === "message" ? Option.some(event.atMs) : Option.none(),
    );

    expect(times).toEqual([0, 20_000, 40_000, 60_000, 120_000, 150_000]);
  });
});

describe("IRC clocks", () => {
  it("reads a log with no hour past 12 as a twelve-hour clock", () => {
    const lines = Array.map(
      ["[12:58] <a> x", "[12:59] <b> y", "[01:00] <a> z", "[01:30] <b> w"],
      parseIrcLine,
    );

    expect(minutesWithRollover(lines)).toEqual([58, 59, 60, 90]);
  });
});
