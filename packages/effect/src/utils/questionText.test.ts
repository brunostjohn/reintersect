import { describe, expect, it } from "@effect/vitest";
import { looksLikeQuestion, QUESTION_TEXT_MAX_CHARS, replyQuestionParts } from "./questionText";

const LONG_REPLY = "how long is the digest window ".repeat(20);

const STRIP_CASES: Array<[string, string, Array<string>]> = [
  ["@Austin Powers @Fabia Becaus", "", ["Austin Powers", "Fabia Becaus"]],
  ["Hey @Austin Powers, review @Launch Plan", "Hey , review", ["Austin Powers", "Launch Plan"]],
  ["@Austin Who owns billing now", "Who owns billing now", ["Austin"]],
  ["REI-123 (https://linear.app/acme/issue/REI-123/fix)", "", []],
  ["https://github.com/acme/repo/pull/1", "", []],
  ["How long is the digest window?", "How long is the digest window?", []],
];

const GATE_CASES: Array<[string, boolean]> = [
  ["@Austin Powers @Fabia Becaus", false],
  ["@Austin Powers", false],
  ["Austin Powers and Fabia Becaus agreed to sell Reintersect", false],
  ["Hello world", false],
  ["Thanks everyone", false],
  ["Shipped", false],
  ["   \n  ", false],
  ["shipping?", false],
  ["I know what we agreed", false],
  ["we ship the rewrite tomorrow", false],
  ["who", false],
  ["who owns", false],
  ["any idea", false],
  ["any idea when", false],
  ["anyone know why", false],
  ["who owns billing", true],
  ["what is that", true],
  ["where are we", true],
  ["is there time", true],
  ["How long is the digest window?", true],
  ["@Austin Powers what did we decide about pricing", true],
  ["Thanks for the writeup. Who owns billing after the migration", true],
  ["Does anyone know when we ship the rewrite", true],
  ["any idea when the digest window changed", true],
];

describe("replyQuestionParts", () => {
  it.each(STRIP_CASES)("strips %j down to %j", (text, body, names) => {
    expect(replyQuestionParts(text)).toStrictEqual({ body, names });
  });
});

describe("looksLikeQuestion", () => {
  it.each(GATE_CASES)("decides %j qualifies: %s", (text, expected) => {
    expect(looksLikeQuestion(text)).toBe(expected);
  });

  it("rejects anything longer than the cap", () => {
    expect(looksLikeQuestion(`${LONG_REPLY}?`)).toBe(false);
    expect(looksLikeQuestion(`${LONG_REPLY.slice(0, QUESTION_TEXT_MAX_CHARS - 1)}?`)).toBe(true);
  });
});
