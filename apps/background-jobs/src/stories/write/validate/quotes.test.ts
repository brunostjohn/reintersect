import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  DEFAULT_EVIDENCE,
  evidenceMap,
  indexed,
  insertMessageRun,
  paragraph,
  passContext,
  QUOTABLE_EVIDENCE,
  rewriteNow,
  sentence,
} from "#stories/write/testFixtures";
import { quoteIsVerbatim, quoteProblems, scrubOutsideQuotes, withoutQuotes } from "./quotes.ts";

const ctx = passContext({ evidence: evidenceMap([...DEFAULT_EVIDENCE, ...QUOTABLE_EVIDENCE]) });

const saying = (text: string, ...cite: ReadonlyArray<string>) =>
  rewriteNow({ paragraphs: [paragraph(sentence(text, ...cite))] });

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

describe("quoteProblems", () => {
  it("accepts a quote that is word for word in an entry the sentence cites", () => {
    expect(
      quoteProblems(ctx, indexed(saying('Ana said "we should ship the beta on Friday."', "e6"))),
    ).toStrictEqual([]);
    expect(
      quoteProblems(ctx, indexed(saying("Kai agreed: “Friday works for me”.", "e7"))),
    ).toStrictEqual([]);
  });

  it("accepts a quote that marks the words it skips with an ellipsis", () => {
    expect(
      quoteProblems(ctx, indexed(saying('Ana wrote "ship the beta … QA is happy".', "e6"))),
    ).toStrictEqual([]);
  });

  it("refuses a quote the cited evidence never says", () => {
    expect(
      kinds(quoteProblems(ctx, indexed(saying('Ana said "the beta is ready to go".', "e6")))),
    ).toStrictEqual(["inexactQuote"]);
  });

  it("refuses a real quote cited to the wrong entry", () => {
    expect(
      kinds(quoteProblems(ctx, indexed(saying('Kai said "Friday works for me".', "e6")))),
    ).toStrictEqual(["inexactQuote"]);
  });

  it("checks the narration of a message run against the quoted messages too", () => {
    expect(
      quoteProblems(
        ctx,
        indexed(
          insertMessageRun("title", {
            narration: sentence('Kai said "Friday works for me" once the icons were done.', "e6"),
          }),
        ),
      ),
    ).toStrictEqual([]);
  });

  it("leaves single quoted words alone", () => {
    expect(quoteProblems(ctx, indexed(saying('The team called it "done".', "e1")))).toStrictEqual(
      [],
    );
  });
});

describe("quote helpers", () => {
  it("matches ignoring case, spacing and typographic apostrophes", () => {
    expect(quoteIsVerbatim("Friday  WORKS for me", ["friday works for me if"])).toBe(true);
    expect(quoteIsVerbatim("we’re close", ["We're close to done."])).toBe(true);
  });

  it("scrubs and checks only the text outside a quote", () => {
    expect(
      scrubOutsideQuotes('Ana — at last — wrote "ship it — now".', (part) =>
        part.replaceAll("—", ","),
      ),
    ).toBe('Ana , at last , wrote "ship it — now".');
    expect(withoutQuotes('Ana wrote "ship it now" today.')).toBe("Ana wrote a quote today.");
  });
});
