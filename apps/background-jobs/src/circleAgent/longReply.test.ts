import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { countSentences, isLongReply, LONG_REPLY_MIN_SENTENCES } from "./longReply";

const PROSE_SENTENCES = [
  "The export finished overnight.",
  "Every workspace got its file.",
  "Northwind had the largest one.",
  "It took four minutes to build.",
  "Streaming kept memory flat.",
  "No retries were needed.",
  "Support closed the open tickets.",
  "Priya checked the totals.",
  "They matched the billing report.",
  "Omar wants to keep the flag on.",
  "We can remove the old path next week.",
];

const prose = (count: number) => Array.take(PROSE_SENTENCES, count).join(" ");

const TABLE = [
  "| Team | Exports |",
  "| --- | --- |",
  ...Array.makeBy(12, (index) => `| Team ${index + 1} | ${index * 10} exports. |`),
].join("\n");

describe("countSentences", () => {
  it("counts prose sentences and keeps abbreviations whole", () => {
    expect(countSentences("Hi there. This is two! And three? e.g. still three.")).toBe(4);
  });

  it("does not split a sentence that wraps across lines", () => {
    expect(countSentences("This sentence wraps\nacross two lines. Then one more.")).toBe(2);
  });

  it("does not count list items", () => {
    expect(countSentences("Steps:\n- first\n- second\n1. third")).toBe(1);
  });

  it("ignores link targets, inline tags and fenced code", () => {
    const markdown = [
      'See [the plan](https://example.com/a.b.c) with <Mention type="person" id="m1" />.',
      "```ts\nconst a = 1. b = 2.\n```",
    ].join("\n\n");

    expect(countSentences(markdown)).toBe(1);
  });

  it("returns zero for blank text", () => {
    expect(countSentences("  \n\n ")).toBe(0);
  });

  it("ignores table rows", () => {
    expect(countSentences(TABLE)).toBe(0);
    expect(countSentences([prose(2), TABLE].join("\n\n"))).toBe(2);
  });

  it("ignores block tags, cards and quotes but keeps the prose between them", () => {
    const markdown = [
      "Errors spiked after the deploy.",
      '<Chart type="line" title="Error rate > 2%">\n<Series name="Errors">\n<Point x="09:00" y={4} />\n</Series>\n</Chart>',
      '<Stats>\n<Stat label="Errors" value={1200} format="number" />\n</Stats>',
      "<Facts>\nService is payments. First seen today.\n</Facts>",
      "<Steps>\nRoll back. Watch the queue. Tell support.\n</Steps>",
      "<Items>\nPAY-212 is open. PAY-219 is closed.\n</Items>",
      '<Callout tone="warning">Retries are still on. Turn them off first.</Callout>',
      '<Card href="https://app.reintersect.com/decisions/retry-cap" />',
      '<Quote call="call-1" segment="s18" />',
      "Dara said it on the call.",
      "<Quote>We agreed to cap retries. Then we test it on Northwind.</Quote>",
      "Rolling back should fix it.",
    ].join("\n\n");

    expect(countSentences(markdown)).toBe(3);
  });

  it("ignores blockquote lines and list items with their continuation lines", () => {
    const markdown = [
      "Here is what Omar wrote.",
      "> Stream the export. Do not build it in memory.\n> It times out otherwise.",
      "Next steps:\n- Ship the streaming query. Then watch it.\n- Close PAY-212.\n1. Tell Northwind.\n   They asked twice.",
    ].join("\n\n");

    expect(countSentences(markdown)).toBe(2);
  });
});

describe("isLongReply", () => {
  it("treats ten or more prose sentences as long", () => {
    expect(isLongReply(prose(LONG_REPLY_MIN_SENTENCES - 1))).toBe(false);
    expect(isLongReply(prose(LONG_REPLY_MIN_SENTENCES))).toBe(true);
    expect(isLongReply(prose(11))).toBe(true);
  });

  it("keeps two sentences above a twelve-row table short", () => {
    expect(isLongReply([prose(2), TABLE].join("\n\n"))).toBe(false);
  });

  it("keeps a short joke back short", () => {
    expect(isLongReply("Ha, fair enough :sweat_smile:")).toBe(false);
  });
});
