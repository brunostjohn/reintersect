import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { looksLikeQuestion, questionText } from "./questionGrammar";
import { looksLikeQuestion as looksLikeQuestionRule } from "./questionText";

const LONG_REPLY = "how long is the digest window ".repeat(20);

const CORPUS: Array<[string, string, boolean]> = [
  ["palette question", "who owns billing", true],
  ["palette question", "what is the deploy command", true],
  ["palette question", "how do we run migrations", true],
  ["palette question", "where is the runbook", true],
  ["palette question", "when did we switch to voyage", true],
  ["palette question", "is there a staging url", true],
  ["palette question", "can austin review this", true],
  ["palette question", "does billing have an owner", true],
  ["palette question", "why is checkout failing", true],
  ["palette question", "which repo has the sandbox image", true],
  ["palette question", "any idea who owns billing", true],
  ["palette question", "anyone know the deploy command", true],
  ["palette question", "whose key is this", true],
  ["palette question", "whom should i ask", true],
  ["palette question", "what time is standup", true],
  ["palette question", "how many repos do we have", true],
  ["palette question", "how much does voyage cost", true],
  ["palette question", "what kind of index is it", true],
  ["palette question", "how to deploy", true],
  ["palette question", "how to run migrations", true],
  ["palette question", "what's the deploy command", true],
  ["palette question", "who's on call", true],
  ["palette question", "where's the runbook", true],
  ["palette question", "who owns billing and invoicing", true],

  ["inverted question", "should we ship tuesday", true],
  ["inverted question", "have we shipped it", true],
  ["inverted question", "has the migration run", true],
  ["inverted question", "did the job run", true],
  ["inverted question", "might this break", true],
  ["inverted question", "must we ship today", true],
  ["inverted question", "will this break prod", true],
  ["inverted question", "will the deploy finish today", true],
  ["inverted question", "could you take a look", true],
  ["inverted question", "would that work", true],
  ["inverted question", "may i merge", true],
  ["inverted question", "are the docs updated", true],
  ["inverted question", "was the deploy green", true],
  ["inverted question", "were the tests green", true],
  ["inverted question", "am i on call", true],
  ["inverted question", "do we have a runbook", true],
  ["inverted question", "do the tests pass", true],
  ["inverted question", "does that work", true],
  ["inverted question", "can the build be reproduced", true],
  ["inverted question", "can i get access", true],
  ["inverted question", "could we ship this week", true],
  ["inverted question", "has a bug been filed", true],

  ["palette lookup", "billing", false],
  ["palette lookup", "billing owner", false],
  ["palette lookup", "who", false],
  ["palette lookup", "who owns", false],
  ["palette lookup", "stripe webhooks", false],
  ["palette lookup", "deploy script", false],
  ["palette lookup", "linear issues q3", false],
  ["palette lookup", "fabia becaus", false],
  ["palette lookup", "voyage embeddings pricing", false],
  ["palette lookup", "sandbox image release", false],
  ["palette lookup", "billing owner q3", false],
  ["palette lookup", "the deploy command", false],
  ["palette lookup", "owner of billing", false],
  ["palette lookup", "whats the deploy command", false],

  ["not a question despite an opener", "what a mess", false],
  ["not a question despite an opener", "what the hell", false],
  ["not a question despite an opener", "what now", false],
  ["not a question despite an opener", "who else", false],
  ["not a question despite an opener", "what else", false],
  ["not a question despite an opener", "how to", false],
  ["not a question despite an opener", "how come", false],
  ["not a question despite an opener", "any idea", false],
  ["not a question despite an opener", "any ideas", false],
  ["not a question despite an opener", "have a look at this", false],
  ["not a question despite an opener", "have a look at the runbook", false],
  ["not a question despite an opener", "have a good weekend", false],
  ["not a question despite an opener", "do me a favor", false],
  ["not a question despite an opener", "will do this later", false],
  ["not a question despite an opener", "will ping you tomorrow", false],
  ["not a question despite an opener", "can be tricky", false],
  ["not a question despite an opener", "should be fine", false],
  ["not a question despite an opener", "is a great idea", false],
  ["not a question despite an opener", "is a known issue", false],
  ["not a question despite an opener", "was a bad idea", false],
  ["not a question despite an opener", "do not merge this yet", false],
  ["not a question despite an opener", "does not work", false],
  ["not a question despite an opener", "is not working", false],
  ["not a question despite an opener", "will not deploy", false],
  ["not a question despite an opener", "a can of beans is heavy", false],

  ["reply question", "@Austin who owns this now", true],
  ["reply question", "does anyone know when the demo is", true],
  ["reply question", "is this still the plan?", true],
  ["reply question", "hey who owns billing", true],
  ["reply question", "Thanks for the writeup. Who owns billing after the migration", true],
  ["reply question", "@Austin Powers what did we decide about pricing", true],
  ["reply question", "any idea when the digest window changed", true],
  ["reply question", "has anyone seen the runbook", true],
  ["reply question", "have you seen the runbook", true],
  ["reply question", "The plan is fine. who owns billing", true],
  ["reply question", "How long is the digest window?", true],

  ["reply chatter", "@Austin Powers @Fabia Becaus", false],
  ["reply chatter", "@Austin Powers", false],
  ["reply chatter", "https://github.com/acme/repo/pull/1", false],
  ["reply chatter", "REI-123 (https://linear.app/acme/issue/REI-123/fix)", false],
  ["reply chatter", "thanks!", false],
  ["reply chatter", "ok will do", false],
  ["reply chatter", "sounds good", false],
  ["reply chatter", "on it", false],
  ["reply chatter", "lgtm", false],
  ["reply chatter", "shipping this now", false],
  ["reply chatter", "shipping?", false],
  ["reply chatter", "i think austin owns billing", false],
  ["reply chatter", "we ship on tuesday", false],
  ["reply chatter", "austin owns billing", false],
  ["reply chatter", "the runbook is in notion", false],
  ["reply chatter", "Austin Powers and Fabia Becaus agreed to sell Reintersect", false],
  ["reply chatter", "I know what we agreed", false],
  ["reply chatter", "Hello world", false],
  ["reply chatter", "Thanks everyone", false],
  ["reply chatter", "Shipped", false],
  ["reply chatter", "   \n  ", false],

  ["hostile input", "?", false],
  ["hostile input", "!!!", false],
  ["hostile input", "🎉🎉🎉", false],
  ["hostile input", "課金の担当者は誰ですか", false],
  ["hostile input", "const who = owns(billing)", false],
];

describe("looksLikeQuestion grammar", () => {
  it.each(CORPUS)("%s: %j qualifies: %s", (_group, text, expected) => {
    expect(looksLikeQuestion(text)).toBe(expected);
  });

  it("rejects anything longer than the cap and keeps the question mark below it", () => {
    expect(looksLikeQuestion(`${LONG_REPLY}?`)).toBe(false);
    expect(looksLikeQuestion("how long is the digest window?")).toBe(true);
  });

  it("answers a repeated query from the memo", () => {
    expect(looksLikeQuestion("who owns billing")).toBe(true);
    expect(looksLikeQuestion("who owns billing")).toBe(true);
    expect(looksLikeQuestion("billing owner")).toBe(false);
    expect(looksLikeQuestion("who owns billing")).toBe(true);
  });
});

describe("questionText grammar", () => {
  it("returns the trimmed question", () => {
    expect(questionText("  who owns billing  ")).toStrictEqual(Option.some("who owns billing"));
  });

  it("returns none for a reply that only names people", () => {
    expect(questionText("@Austin Powers @Fabia Becaus")).toStrictEqual(Option.none());
  });
});

describe("grammar against the fallback rule", () => {
  it("reports where the two disagree", () => {
    const moved = CORPUS.filter(
      ([, text]) => looksLikeQuestion(text) !== looksLikeQuestionRule(text),
    );

    for (const [group, text, expected] of moved) {
      console.info(
        `[questionGrammar] ${group}: ${JSON.stringify(text)} grammar=${expected} rule=${!expected}`,
      );
    }

    console.info(`[questionGrammar] ${moved.length} of ${CORPUS.length} inputs moved`);
    expect(moved.length).toBeLessThan(CORPUS.length);
  });
});
