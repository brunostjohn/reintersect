import type {
  ConversationExternalWaitsResult,
  PersonByIdResult,
  PersonMergeSuggestionsResult,
  PersonPromisesResult,
} from "@reintersect/zero";
import { describe, expect, it } from "vitest";
import {
  externalPromiseViews,
  externalWaitAuthor,
  externalWaitViews,
  personCardPerson,
  personMergeViews,
  personPromiseViews,
  personWaitViews,
  sortEncounters,
  withExternalWaitAuthors,
} from "./personCardView";

const AT = Date.UTC(2026, 9, 22);

const sam = {
  id: "person-sam",
  organizationId: "org",
  kind: "external" as const,
  memberId: null,
  name: "Sam Lee",
  normalizedName: "sam lee",
  email: "sam@acme.com",
  domain: null,
  mergedIntoId: null,
  createdById: null,
  createdAt: AT,
  updatedAt: AT,
};

const samuel = { ...sam, id: "person-samuel", name: "Samuel Lee", email: null };

const personRow: NonNullable<PersonByIdResult> = {
  ...sam,
  member: undefined,
  mergedInto: undefined,
};

const suggestion = (
  overrides: Partial<PersonMergeSuggestionsResult[number]>,
): PersonMergeSuggestionsResult[number] => ({
  id: "merge-1",
  organizationId: "org",
  personAId: "person-sam",
  personBId: "person-samuel",
  reason: "name",
  score: 0.9,
  dismissedAt: null,
  dismissedById: null,
  createdAt: AT,
  personA: sam,
  personB: samuel,
  ...overrides,
});

const promise = (
  overrides: Partial<PersonPromisesResult[number]>,
): PersonPromisesResult[number] => ({
  id: "promise-1",
  organizationId: "org",
  personId: "person-sam",
  teamId: "team",
  postId: null,
  owedToMemberId: "member-bruno",
  text: "Send the quote",
  quote: null,
  dueAt: AT,
  source: "call",
  sourceKey: "call:1:4",
  callId: "call-1",
  voiceMemoId: null,
  probable: false,
  status: "open",
  resolvedAt: null,
  resolvedById: null,
  resolution: null,
  resolutionRef: null,
  overdueNotifiedAt: null,
  createdAt: AT,
  updatedAt: AT,
  owedTo: undefined,
  ...overrides,
});

const wait = (
  overrides: Partial<ConversationExternalWaitsResult[number]>,
): ConversationExternalWaitsResult[number] => ({
  id: "wait-1",
  organizationId: "org",
  teamId: "team",
  postId: "post",
  personId: "person-sam",
  since: AT,
  why: "Bruno asked for the seat count",
  source: "call",
  sourceRef: "call-1:4",
  probable: false,
  resolvedAt: null,
  resolvedById: null,
  resolution: null,
  resolutionRef: null,
  createdAt: AT,
  updatedAt: AT,
  person: sam,
  ...overrides,
});

describe("personCardPerson", () => {
  it("falls back to the email domain for an external's company", () => {
    expect(personCardPerson(personRow).company).toBe("acme.com");
  });

  it("prefers the stored domain", () => {
    expect(personCardPerson({ ...personRow, domain: "acme.io" }).company).toBe("acme.io");
  });

  it("never shows a company for a workspace member", () => {
    expect(personCardPerson({ ...personRow, kind: "member", memberId: "m" }).company).toBeNull();
  });
});

describe("personMergeViews", () => {
  it("names the other person from either side of the pair", () => {
    expect(personMergeViews([suggestion({})], "person-sam")[0]?.otherName).toBe("Samuel Lee");
    expect(personMergeViews([suggestion({})], "person-samuel")[0]?.otherName).toBe("Sam Lee");
  });

  it("skips a suggestion whose other person was merged away", () => {
    expect(personMergeViews([suggestion({ personB: undefined })], "person-sam")).toEqual([]);
  });
});

describe("personPromiseViews", () => {
  it("keeps only open promises, owned by the person", () => {
    const views = personPromiseViews({
      rows: [promise({}), promise({ id: "promise-2", status: "kept" })],
      ownerName: "Sam Lee",
    });

    expect(views.map(({ id }) => id)).toEqual(["promise-1"]);
    expect(views[0]?.ownerName).toBe("Sam Lee");
    expect(views[0]?.owedToName).toBeNull();
  });

  it("keeps whether the owner was probably them", () => {
    const views = personPromiseViews({
      rows: [promise({}), promise({ id: "promise-2", probable: true })],
      ownerName: "Sam Lee",
    });

    expect(views.map(({ id, probable }) => [id, probable])).toEqual([
      ["promise-1", false],
      ["promise-2", true],
    ]);
  });
});

describe("externalWaitViews", () => {
  it("drops waits on members and waits without a person", () => {
    const views = externalWaitViews([
      wait({}),
      wait({ id: "wait-2", person: { ...sam, kind: "member" } }),
      wait({ id: "wait-3", person: undefined }),
    ]);

    expect(views.map(({ id }) => id)).toEqual(["wait-1"]);
  });

  it("keeps whether the wait is probably on them", () => {
    const views = externalWaitViews([wait({}), wait({ id: "wait-2", probable: true })]);

    expect(views.map(({ id, probable }) => [id, probable])).toEqual([
      ["wait-1", false],
      ["wait-2", true],
    ]);
  });
});

describe("personWaitViews", () => {
  it("names the conversation each wait is in", () => {
    const views = personWaitViews([
      { titleText: "Acme renewal", externalWaits: [wait({}), wait({ id: "wait-2" })] },
      { titleText: "  ", externalWaits: [wait({ id: "wait-3" })] },
    ]);

    expect(views.map(({ id, conversationTitle }) => [id, conversationTitle])).toEqual([
      ["wait-1", "Acme renewal"],
      ["wait-2", "Acme renewal"],
      ["wait-3", null],
    ]);
  });
});

describe("externalPromiseViews", () => {
  it("names the outside owner and skips a promise whose person is gone", () => {
    const views = externalPromiseViews([
      { ...promise({}), person: sam, owedTo: { user: { name: "Bruno St John" } } },
      { ...promise({ id: "promise-2" }), person: undefined },
    ]);

    expect(views.map(({ id, ownerName, owedToName }) => [id, ownerName, owedToName])).toEqual([
      ["promise-1", "Sam Lee", "Bruno St John"],
    ]);
  });

  it("marks a promise from a guessed voice as probable", () => {
    const [view] = externalPromiseViews([{ ...promise({ probable: true }), person: sam }]);

    expect(view?.probable).toBe(true);
  });
});

describe("withExternalWaitAuthors", () => {
  it("adds each external person once", () => {
    const views = externalWaitViews([wait({})]);
    const already = externalWaitAuthor({
      personId: "person-sam",
      name: "Sam Lee",
      probable: false,
    });
    const authors = withExternalWaitAuthors([already], views);

    expect(authors).toHaveLength(1);
    expect(authors[0]?.personId).toBe("person-sam");
    expect(authors[0]?.shortName).toBe("Sam Lee");
  });

  it("carries a probable wait onto the author the status chip reads", () => {
    const authors = withExternalWaitAuthors([], externalWaitViews([wait({ probable: true })]));

    expect(authors[0]?.probable).toBe(true);
  });
});

describe("sortEncounters", () => {
  it("lists the newest meeting or memo first", () => {
    const sorted = sortEncounters([
      { key: "old", kind: "memo", title: null, at: 1, href: null },
      { key: "new", kind: "meeting", title: "Acme", at: 2, href: null },
    ]);

    expect(sorted.map(({ key }) => key)).toEqual(["new", "old"]);
  });
});
