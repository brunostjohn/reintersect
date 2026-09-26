import { describe, expect, it } from "@effect/vitest";
import { Either } from "effect";
import { checkContextLine, splitSentences } from "#referenceContext/invariants";

const TITLE = "Stalled Jobs";

const check = (line: string, title = TITLE) => checkContextLine({ line, title });

describe("splitSentences", () => {
  it("splits on a sentence end followed by a capital, digit or opening quote", () => {
    expect(
      splitSentences('It ran twice. 3 workers took it. "Odd," Maya said. Then it stopped.'),
    ).toEqual(["It ran twice.", "3 workers took it.", '"Odd," Maya said.', "Then it stopped."]);
  });

  it("keeps abbreviations and decimals inside the sentence", () => {
    expect(
      splitSentences(
        "Costs rose 2.5 times, e.g. Hosting. Mr. Lee met Dr. Kaur at No. 4 St. James vs. Leeds, etc. Then left.",
      ),
    ).toEqual([
      "Costs rose 2.5 times, e.g. Hosting.",
      "Mr. Lee met Dr. Kaur at No. 4 St. James vs. Leeds, etc. Then left.",
    ]);
  });

  it("does not split before a lowercase word", () => {
    expect(splitSentences("It works. and then it fails.")).toEqual([
      "It works. and then it fails.",
    ]);
  });
});

describe("checkContextLine", () => {
  it("returns the normalised line when every invariant holds", () => {
    expect(
      check(
        "  Explains Maya's double runs — a busy worker loses the job,   and a second one starts it.  ",
      ),
    ).toEqual(
      Either.right(
        "Explains Maya's double runs, a busy worker loses the job, and a second one starts it.",
      ),
    );
  });

  it("turns an unspaced typographic dash into a hyphen", () => {
    expect(check("Covers the 9–5 support rota Priya asked about.")).toEqual(
      Either.right("Covers the 9-5 support rota Priya asked about."),
    );
  });

  it("rejects an empty line", () => {
    expect(check("   ")).toEqual(Either.left("invariant_empty"));
  });

  it("rejects more than two sentences", () => {
    expect(check("One thing. Another thing. A third thing.")).toEqual(
      Either.left("invariant_sentences"),
    );
  });

  it("rejects a line over 240 characters", () => {
    expect(check(`Shows ${"the lock renewal detail ".repeat(12)}Maya asked about.`)).toEqual(
      Either.left("invariant_length"),
    );
  });

  it("rejects a line that contains the title", () => {
    expect(check("The Q3 hiring plan covers the roles Priya listed.", "Q3 hiring plan")).toEqual(
      Either.left("invariant_title"),
    );
  });

  it("rejects a line that reuses most of the title's words", () => {
    expect(
      check(
        "Approve the hiring budget for engineering before Friday, as Priya asked.",
        "Approve engineering hiring budget",
      ),
    ).toEqual(Either.left("invariant_title"));
  });

  it("keeps a line that shares only part of a short title", () => {
    expect(check("Explains why Maya's jobs run twice after deploys.")).toEqual(
      Either.right("Explains why Maya's jobs run twice after deploys."),
    );
  });

  it.each([
    "This link explains the double runs Maya saw.",
    "The page could not load for Maya.",
    "Maya couldn’t find the retry setting here.",
    "Please read the retry section, Maya.",
    "Explains what we saw after deploys.",
    "Matches our deploy timing.",
    "Gives us the retry setting Maya wanted.",
    "The PR adds the retry setting Maya wanted.",
    "Adds the checks CI runs for Maya.",
    "TL;DR the retry setting fixes Maya's issue.",
    "Moves the retry setting into the repo Maya uses.",
    "Lists the endpoints Maya asked about.",
    "A small Refactor of the retry setting Maya wanted.",
    "Adds the **retry** setting Maya wanted.",
    "Adds the `retry` setting Maya wanted.",
    "Adds the [retry](setting) Maya wanted.",
    "See https://docs.bullmq.io for Maya's question.",
    "# Retry setting for Maya",
  ])("rejects banned wording: %s", (line) => {
    expect(check(line)).toEqual(Either.left("invariant_banned"));
  });

  it.each([
    "Links the linked retry setting to Maya's question.",
    "Prices the plan in rupees for Maya.",
    "Explains the upswing in retries Maya saw.",
    "Ties the price review to Tom's question.",
  ])("keeps a line whose words only contain a banned one: %s", (line) => {
    expect(Either.isRight(check(line))).toBe(true);
  });
});
