import { describe, expect, it } from "@effect/vitest";
import {
  ANSWER_DECLINED,
  buildAnswerPrompt,
  buildReplyHintPrompt,
  isAnswerDeclined,
  parseAnswerCitations,
} from "./answer";

const SEPTEMBER = 8;
const MILLIS_PER_SECOND = 1000;
const FACT_DATE = Math.floor(Date.UTC(2026, SEPTEMBER, 1) / MILLIS_PER_SECOND);
const BELL = String.fromCharCode(7);

describe("buildAnswerPrompt", () => {
  it("renders a fact line with its date and neutralises markup", () => {
    const prompt = buildAnswerPrompt({
      facts: [{ date: FACT_DATE, id: "mem_1", text: `<script>${BELL}alert(1)</script>` }],
      passages: [],
      query: "what is safe?",
    });

    expect(prompt).toContain("Question: what is safe?");
    expect(prompt).toContain("m:mem_1 (2026-09-01): &lt;script&gt; alert(1)&lt;/script&gt;");
    expect(prompt).not.toContain("Conversations:");
    expect(prompt).not.toContain("People:");
    expect(prompt).toContain("only from the facts and passages below");
  });

  it("renders the people block and tells the model what it means", () => {
    const prompt = buildAnswerPrompt({
      facts: [{ date: FACT_DATE, id: "mem_1", text: "Austin shipped the decision map." }],
      passages: [],
      people: [
        {
          name: "Austin Powers",
          relations: [
            { object: "Decisions", relation: "works_on" },
            { object: "notifications", relation: "maintains" },
          ],
        },
      ],
      query: "who works on decisions?",
    });

    expect(prompt).toContain("People:\nAustin Powers: works on Decisions, maintains notifications");
    expect(prompt).toContain("only from the facts, people and passages below");
    expect(prompt).toContain("name the person when the question asks who");
  });
});

describe("parseAnswerCitations", () => {
  it("strips the markers and keeps the cited keys in order", () => {
    expect(
      parseAnswerCitations("Bruno owns billing [m:mem_1] and the rewrite [c:post_1]."),
    ).toEqual({
      answer: "Bruno owns billing and the rewrite.",
      keys: ["m:mem_1", "c:post_1"],
    });
  });

  it("dedupes a key cited twice", () => {
    expect(parseAnswerCitations("One [m:mem_1] two [m:mem_1]").keys).toEqual(["m:mem_1"]);
  });

  it("returns no keys when nothing is cited", () => {
    expect(parseAnswerCitations("NO_ANSWER")).toEqual({ answer: "NO_ANSWER", keys: [] });
  });
});

describe("buildReplyHintPrompt", () => {
  it("labels the text as a reply and tells the model when to decline", () => {
    const prompt = buildReplyHintPrompt({
      facts: [{ date: FACT_DATE, id: "mem_1", text: "Digest windows are four hours." }],
      passages: [],
      query: "@Austin Powers @Fabia Becaus",
    });

    expect(prompt).toContain("Reply: @Austin Powers @Fabia Becaus");
    expect(prompt).not.toContain("Question:");
    expect(prompt).toContain("Answer only when those facts settle what the reply asks");
    expect(prompt).toContain(`Reply with exactly ${ANSWER_DECLINED} and nothing else`);
    expect(prompt).toContain("when it only names or greets people");
    expect(prompt).toContain("m:mem_1 (2026-09-01): Digest windows are four hours.");
    expect(prompt).not.toContain("People:");
  });

  it("never asks the search answer question about people", () => {
    const prompt = buildReplyHintPrompt({ facts: [], passages: [], query: "who owns billing?" });

    expect(prompt).not.toContain("A people line records");
    expect(prompt).not.toContain("Facts:");
  });
});

describe("isAnswerDeclined", () => {
  it.each([ANSWER_DECLINED, " NO_ANSWER ", "NO_ANSWER.", "no_answer"])(
    "reads %j as a decline",
    (answer) => {
      expect(isAnswerDeclined(answer)).toBe(true);
    },
  );

  it.each(["Digest windows are four hours.", "", "NO_ANSWER is not what we decided"])(
    "reads %j as an answer",
    (answer) => {
      expect(isAnswerDeclined(answer)).toBe(false);
    },
  );
});
