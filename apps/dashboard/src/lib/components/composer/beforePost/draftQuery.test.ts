import { describe, expect, it } from "vitest";
import {
  canonicalDraftQuery,
  canonicalDraftTitle,
  shouldRefetchDraftQuery,
  tokenOverlap,
} from "./draftQuery";

const TITLE = "Where should billing live, now that invoicing moved?";
const TITLE_QUERY = "where should billing live now that invoicing moved";
const SHORT_CONTENT = "We keep arguing about who owns invoicing and dunning emails.";
const CONTENT = "We keep arguing about who owns invoicing, dunning, and the pricing page.";
const CONTENT_QUERY = "we keep arguing about who owns invoicing dunning and the pricing page";

describe("canonicalDraftQuery", () => {
  it("reads punctuation, case, and spacing as the same query", () => {
    const punctuated = canonicalDraftQuery({
      title: "Hello, world! Who owns Billing here?",
      content: "",
    });
    const plain = canonicalDraftQuery({
      title: "hello   world who owns billing here",
      content: "",
    });

    expect(punctuated).toBe("hello world who owns billing here");
    expect(plain).toBe(punctuated);
  });

  it("keeps contractions as one word", () => {
    expect(canonicalDraftQuery({ title: "We don't know who owns billing", content: "" })).toBe(
      "we dont know who owns billing",
    );
  });

  it("stays away until the draft reaches six words", () => {
    expect(canonicalDraftQuery({ title: "Where should billing live", content: "" })).toBeNull();
    expect(canonicalDraftQuery({ title: "Where should billing live in March", content: "" })).toBe(
      "where should billing live in march",
    );
  });

  it("leads with the title and ignores a body under twelve words", () => {
    expect(canonicalDraftQuery({ title: TITLE, content: SHORT_CONTENT })).toBe(TITLE_QUERY);
  });

  it("joins the body once it reaches twelve words", () => {
    expect(canonicalDraftQuery({ title: TITLE, content: CONTENT })).toBe(
      `${TITLE_QUERY} ${CONTENT_QUERY}`,
    );
  });

  it("caps the body at three hundred characters of whole words", () => {
    const words = Array.from({ length: 90 }, (_, index) => `topic${index}`);
    const query = canonicalDraftQuery({ title: TITLE, content: words.join(" ") });
    const body = query?.slice(TITLE_QUERY.length + 1) ?? "";

    expect(body.length).toBeGreaterThan(290);
    expect(body.length).toBeLessThanOrEqual(300);
    expect(words.join(" ").startsWith(`${body} `)).toBe(true);
  });

  it("caps the whole query at four hundred characters of whole words", () => {
    const words = Array.from({ length: 120 }, (_, index) => `subject${index}`);
    const query = canonicalDraftQuery({ title: words.join(" "), content: "" }) ?? "";

    expect(query.length).toBeGreaterThan(390);
    expect(query.length).toBeLessThanOrEqual(400);
    expect(words.join(" ").startsWith(`${query} `)).toBe(true);
  });
});

describe("canonicalDraftTitle", () => {
  it("strips what does not change a word", () => {
    expect(canonicalDraftTitle(TITLE)).toBe(TITLE_QUERY);
    expect(canonicalDraftTitle("  Where SHOULD billing  live -- now that invoicing moved  ")).toBe(
      TITLE_QUERY,
    );
  });
});

describe("tokenOverlap", () => {
  it("reads a title that only grew as unchanged", () => {
    expect(tokenOverlap(TITLE_QUERY, `${TITLE_QUERY} and who owns dunning`)).toBe(1);
  });

  it("reads an unrelated title as changed", () => {
    expect(tokenOverlap(TITLE_QUERY, "who reviews the onboarding checklist every quarter")).toBe(0);
  });

  it("scores a half kept title at the floor", () => {
    expect(tokenOverlap("alpha beta gamma delta", "alpha beta epsilon zeta")).toBe(0.5);
  });

  it("reads an emptied title as changed", () => {
    expect(tokenOverlap(TITLE_QUERY, "")).toBe(0);
    expect(tokenOverlap("", "")).toBe(1);
  });
});

describe("shouldRefetchDraftQuery", () => {
  it("asks the first time without a gate", () => {
    expect(shouldRefetchDraftQuery(null, "where should billing live in march")).toBe(true);
  });

  it("holds until three words change", () => {
    expect(shouldRefetchDraftQuery(TITLE_QUERY, TITLE_QUERY)).toBe(false);
    expect(shouldRefetchDraftQuery(TITLE_QUERY, `${TITLE_QUERY} plus dunning`)).toBe(false);
    expect(shouldRefetchDraftQuery(TITLE_QUERY, `${TITLE_QUERY} plus dunning ownership`)).toBe(
      true,
    );
  });

  it("counts lost words too", () => {
    expect(shouldRefetchDraftQuery(TITLE_QUERY, "where should billing live now")).toBe(true);
  });

  it("reads reordered words as the same query", () => {
    expect(
      shouldRefetchDraftQuery(TITLE_QUERY, "moved invoicing that now live billing should where"),
    ).toBe(false);
  });
});
