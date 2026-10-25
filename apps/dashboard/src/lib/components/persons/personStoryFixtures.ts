// i18n-ignore-file: story fixture names, companies, waits and promises are sample user content.
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type {
  PersonCardAudience,
  PersonCardPerson,
  PersonEncounter,
  PersonMergeView,
  PersonPromiseView,
  PersonWaitView,
} from "./types";
import { Array } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export const PERSON_STORY_NOW = Date.UTC(2026, 9, 22, 15, 0);

const HOUR = 3_600_000;

const DAY = 24 * HOUR;

export const STORY_AUDIENCE: PersonCardAudience = {
  kind: "circle",
  teamId: "team-launch",
  teamSlug: "launch",
};

export const STORY_SAM: PersonCardPerson = {
  personId: "person-sam",
  name: "Sam Lee",
  kind: "external",
  memberId: null,
  company: "acme.com",
  user: null,
};

export const STORY_PRIYA_MEMBER: PersonCardPerson = {
  personId: "person-priya",
  name: "Priya Raman",
  kind: "member",
  memberId: "member-priya",
  company: null,
  user: { name: "Priya Raman", firstName: "Priya", lastName: "Raman" },
};

export const STORY_MERGES: ReadonlyArray<PersonMergeView> = [
  {
    id: "merge-sam-samuel",
    otherPersonId: "person-samuel",
    otherName: "Samuel Lee",
    reason: "name",
  },
];

export const STORY_SEAT_WAIT: PersonWaitView = {
  id: "wait-seat-count",
  personId: "person-sam",
  name: "Sam Lee",
  why: "Bruno asked Sam to confirm the seat count before Thursday's renewal call.",
  since: PERSON_STORY_NOW - 2 * DAY,
  conversationTitle: "Acme renewal",
  probable: false,
};

export const STORY_PROCUREMENT_WAIT: PersonWaitView = {
  id: "wait-procurement",
  personId: "person-dana",
  name: "Dana Whitfield",
  why: "Priya asked Dana when procurement can sign off on the annual plan.",
  since: PERSON_STORY_NOW - DAY,
  conversationTitle: null,
  probable: false,
};

export const STORY_WAITS: ReadonlyArray<PersonWaitView> = [STORY_SEAT_WAIT];

export const STORY_PROBABLE_SEAT_WAIT: PersonWaitView = { ...STORY_SEAT_WAIT, probable: true };

export const STORY_PROBABLE_PROCUREMENT_WAIT: PersonWaitView = {
  ...STORY_PROCUREMENT_WAIT,
  probable: true,
};

export const STORY_PROMISES: ReadonlyArray<PersonPromiseView> = [
  {
    id: "promise-quote",
    personId: "person-sam",
    ownerName: "Sam Lee",
    text: "Send the revised quote with the annual option and the usage numbers attached.",
    dueAt: PERSON_STORY_NOW + 2 * DAY,
    owedToName: "Bruno St John",
    probable: false,
  },
  {
    id: "promise-security",
    personId: "person-sam",
    ownerName: "Sam Lee",
    text: "Share Acme's security questionnaire with the team.",
    dueAt: PERSON_STORY_NOW - DAY,
    owedToName: "Priya Raman",
    probable: false,
  },
  {
    id: "promise-intro",
    personId: "person-sam",
    ownerName: "Sam Lee",
    text: "Introduce us to their procurement lead.",
    dueAt: null,
    owedToName: null,
    probable: false,
  },
];

export const STORY_PROBABLE_PROMISES: ReadonlyArray<PersonPromiseView> = Array.map(
  STORY_PROMISES,
  (promise, index) => ({ ...promise, probable: index !== 1 }),
);

const MEETING_TITLES = [
  "Acme renewal",
  "Pricing floor review",
  "Acme onboarding kickoff",
  "Quarterly business review",
  "Security questionnaire walkthrough",
  "Procurement intro",
];

export const storyEncounters = (count: number): ReadonlyArray<PersonEncounter> =>
  Array.makeBy(count, (index) => {
    const memo = index % 3 === 1;

    return {
      key: `encounter-${index}`,
      kind: memo ? "memo" : "meeting",
      title: memo ? null : (MEETING_TITLES[index % MEETING_TITLES.length] ?? null),
      at: PERSON_STORY_NOW - (index * 4 + 1) * DAY,
      href: `#encounter-${index}`,
    };
  });

export type PersonStoryLoad = "ready" | "loading" | "failed" | "missing";

const SAM_ROW = {
  id: "person-sam",
  organizationId: "organization-story",
  kind: "external",
  memberId: null,
  name: "Sam Lee",
  normalizedName: "sam lee",
  email: "sam@acme.com",
  domain: "acme.com",
  mergedIntoId: null,
  createdById: "member-story",
  createdAt: PERSON_STORY_NOW - 30 * DAY,
  updatedAt: PERSON_STORY_NOW - 30 * DAY,
};

const SAMUEL_ROW = { ...SAM_ROW, id: "person-samuel", name: "Samuel Lee", email: null };

const MERGE_ROWS = [
  {
    id: "merge-sam-samuel",
    organizationId: "organization-story",
    personAId: "person-sam",
    personBId: "person-samuel",
    reason: "name",
    score: 0.91,
    dismissedAt: null,
    dismissedById: null,
    createdAt: PERSON_STORY_NOW - DAY,
    personA: SAM_ROW,
    personB: SAMUEL_ROW,
  },
];

const PROMISE_ROWS = Array.map(STORY_PROMISES, (promise, index) => ({
  id: promise.id,
  organizationId: "organization-story",
  personId: promise.personId,
  teamId: "team-launch",
  postId: null,
  owedToMemberId: promise.owedToName === null ? null : `member-${index}`,
  text: promise.text,
  quote: null,
  dueAt: promise.dueAt,
  source: "call",
  sourceKey: `call:story:${index}`,
  callId: "call-story",
  voiceMemoId: null,
  probable: promise.probable,
  status: "open",
  resolvedAt: null,
  createdAt: PERSON_STORY_NOW - (index + 1) * DAY,
  updatedAt: PERSON_STORY_NOW - (index + 1) * DAY,
  owedTo:
    promise.owedToName === null
      ? undefined
      : { id: `member-${index}`, user: { name: promise.owedToName } },
}));

export const STORY_WAIT_ROWS = Array.map(STORY_WAITS, (wait) => ({
  id: wait.id,
  organizationId: "organization-story",
  teamId: "team-launch",
  postId: "post-acme-renewal",
  personId: wait.personId,
  since: wait.since,
  why: wait.why,
  source: "call",
  sourceRef: "call-story:12",
  probable: wait.probable,
  resolvedAt: null,
  createdAt: wait.since,
  updatedAt: wait.since,
  person: SAM_ROW,
}));

const READY_VIEWS: Readonly<Record<string, StoryZeroView>> = {
  "people.personById": { current: SAM_ROW, details: COMPLETE },
  "people.mergeSuggestions": { current: MERGE_ROWS, details: COMPLETE },
  "people.promises": { current: PROMISE_ROWS, details: COMPLETE },
  "conversation.externalWaits": { current: STORY_WAIT_ROWS, details: COMPLETE },
};

const LOAD_DETAILS = { loading: UNKNOWN, failed: ERRORED, missing: COMPLETE };

const SINGULAR_QUERIES: ReadonlySet<string> = new Set(["people.personById", "people.personMetIn"]);

const NO_VIEW: StoryZeroView = { current: undefined, details: COMPLETE };

export const personViewFor =
  (load: PersonStoryLoad) =>
  (queryName: string | undefined): StoryZeroView => {
    const name = queryName ?? "";

    if (load === "ready") return READY_VIEWS[name] ?? NO_VIEW;

    return {
      current: SINGULAR_QUERIES.has(name) ? undefined : [],
      details: LOAD_DETAILS[load],
    };
  };
