import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { parseTranscript } from "./transcript.ts";

const PEOPLE = [{ id: "ada" }, { id: "kai" }];

const parse = (transcript: string) =>
  parseTranscript({ transcript, circleId: "launch", people: PEOPLE });

describe("parseTranscript", () => {
  it("parses ids, clocks, gold, mentions and references", () => {
    const parsed = parse(`
m01 0:05.1 ada pricing | @Kai is [ref:github:pr:2062] the right fix?
m02 1:02:03 kai smalltalk | morning
`);

    expect(parsed).toEqual(
      Either.right([
        {
          kind: "message",
          id: "m01",
          atMs: 5100,
          circleId: "launch",
          authorId: "ada",
          text: "@Kai is [ref:github:pr:2062] the right fix?",
          pane: false,
          mentions: ["kai"],
          references: ["github:pr:2062"],
          attachments: [],
          gold: "pricing",
          hard: false,
        },
        {
          kind: "message",
          id: "m02",
          atMs: 3_723_000,
          circleId: "launch",
          authorId: "kai",
          text: "morning",
          pane: false,
          mentions: [],
          references: [],
          attachments: [],
          gold: "smalltalk",
          hard: false,
        },
      ]),
    );
  });

  it("reads flags", () => {
    const parsed = parse(
      "m03 0:10 kai pricing reply=m01 thread=m01 pane hard circle=eng attach=image:a.png attach=doc | ok",
    );

    expect(Either.map(parsed, ([message]) => message)).toEqual(
      Either.right({
        kind: "message",
        id: "m03",
        atMs: 10_000,
        circleId: "eng",
        authorId: "kai",
        text: "ok",
        replyToId: "m01",
        threadRootId: "m01",
        pane: true,
        mentions: [],
        references: [],
        attachments: [{ kind: "image", name: "a.png" }, { kind: "doc" }],
        gold: "pricing",
        hard: true,
      }),
    );
  });

  it("allows an empty text after the separator", () => {
    const parsed = parse("m04 0:11 kai pricing attach=gif |");

    expect(Either.map(parsed, ([message]) => message.text)).toEqual(Either.right(""));
  });

  it.each([
    "m01 0:00 ada pricing",
    "m01 soon ada pricing | hi",
    "m01 0:00 ada pricing bogus | hi",
    "m01 0:00 ada pricing attach=pdf:x | hi",
    "m01 0:00 ada pricing | hi @Nobody",
  ])("reports the failing line for %s", (line) => {
    const parsed = parse(`\n${line}`);

    expect(Either.match(parsed, { onLeft: (error) => error.line, onRight: () => 0 })).toBe(2);
  });
});
