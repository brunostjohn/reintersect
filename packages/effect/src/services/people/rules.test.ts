import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  companyDomainOf,
  EMAIL_SUGGESTION_SCORE,
  mergeConflictOf,
  NAME_SUGGESTION_SCORE,
  nameSuggestionOf,
  strongestPerPerson,
} from "./rules";

const external = (id: string, mergedIntoId: string | null = null) => ({
  id,
  kind: "external" as const,
  mergedIntoId,
});

describe("mergeConflictOf", () => {
  it("allows merging a live external into a live person", () => {
    expect(
      mergeConflictOf({ source: external("a"), target: external("b"), sourceRootId: "a" }),
    ).toStrictEqual(Option.none());
  });

  it("allows a source already merged somewhere on the target's chain", () => {
    expect(
      mergeConflictOf({ source: external("a", "b"), target: external("c"), sourceRootId: "c" }),
    ).toStrictEqual(Option.none());
  });

  it.each([
    ["target_merged", external("a"), external("b", "c"), "a"],
    ["source_merged", external("a", "c"), external("b"), "c"],
    ["member_source", { id: "a", kind: "member" as const, mergedIntoId: null }, external("b"), "a"],
  ] as const)("refuses %s", (reason, source, target, sourceRootId) => {
    expect(mergeConflictOf({ source, target, sourceRootId })).toStrictEqual(Option.some(reason));
  });
});

describe("companyDomainOf", () => {
  it("prefers the stored domain, then the email's", () => {
    expect(companyDomainOf({ domain: "acme.com", email: "dana@globex.com" })).toStrictEqual(
      Option.some("acme.com"),
    );
    expect(companyDomainOf({ domain: null, email: "dana@globex.com" })).toStrictEqual(
      Option.some("globex.com"),
    );
  });

  it("ignores public mail providers", () => {
    expect(companyDomainOf({ domain: null, email: "dana@gmail.com" })).toStrictEqual(Option.none());
  });
});

describe("nameSuggestionOf", () => {
  const subject = { kind: "external" as const, domain: null, email: "dana@acme.com" };

  it("scores a same-company namesake in a shared circle as an email match", () => {
    expect(
      nameSuggestionOf(subject, {
        id: "b",
        kind: "external",
        domain: "acme.com",
        email: null,
        sharedCircle: true,
      }),
    ).toStrictEqual(Option.some({ personId: "b", reason: "email", score: EMAIL_SUGGESTION_SCORE }));
  });

  it("scores any other namesake as a name match", () => {
    expect(
      nameSuggestionOf(subject, {
        id: "b",
        kind: "external",
        domain: "acme.com",
        email: null,
        sharedCircle: false,
      }),
    ).toStrictEqual(Option.some({ personId: "b", reason: "name", score: NAME_SUGGESTION_SCORE }));
  });

  it("never suggests merging two members", () => {
    expect(
      nameSuggestionOf(
        { ...subject, kind: "member" },
        { id: "b", kind: "member", domain: null, email: null, sharedCircle: true },
      ),
    ).toStrictEqual(Option.none());
  });
});

describe("strongestPerPerson", () => {
  it("keeps the best-scoring reason for each person", () => {
    expect(
      strongestPerPerson([
        { personId: "b", reason: "name", score: 0.6 },
        { personId: "b", reason: "voice", score: 0.71 },
        { personId: "a", reason: "voice", score: 0.65 },
      ]),
    ).toStrictEqual([
      { personId: "a", reason: "voice", score: 0.65 },
      { personId: "b", reason: "voice", score: 0.71 },
    ]);
  });
});
