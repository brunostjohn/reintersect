import type {
  ExternalReferenceDetails,
  GranolaReferenceDetails,
  LinearCycleDetails,
  LinearProjectDetails,
} from "@reintersect/effect/schema";
import type { ReferenceMemberFixture, ReferenceZeroState } from "./connectorRecordFixtures";
import type { ExternalReferenceAdapter } from "./types";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
} from "@reintersect/effect/schema";
import { connectorRecordOf, placeholderRecordOf } from "./connectorRecordFixtures";

export type ReferenceStoryMode =
  | "loading"
  | "fetching"
  | "ready"
  | "placeholder"
  | "removed"
  | "rateLimited"
  | "disconnected"
  | "unavailable"
  | "inaccessible";

const REMOVED_AT = Date.parse("2026-09-18T09:00:00.000Z");

export const referenceStoryZero = (
  mode: ReferenceStoryMode,
  details: ExternalReferenceDetails,
  members: readonly ReferenceMemberFixture[] = [],
): ReferenceZeroState => {
  const orgId = `story-${mode}`;

  if (mode === "loading") return { orgId, members, complete: false };
  if (mode === "fetching") return { orgId, members };
  if (mode === "ready") return { orgId, members, row: connectorRecordOf(details) };
  if (mode === "placeholder") return { orgId, members, row: placeholderRecordOf(details) };
  if (mode === "removed") {
    return { orgId, members, row: connectorRecordOf(details, { goneAt: REMOVED_AT }) };
  }

  return { orgId, members };
};

const storyFailure = (mode: ReferenceStoryMode) => {
  if (mode === "rateLimited") {
    return new ExternalReferenceRateLimited({
      message: "Fixture limit",
      retryAt: Date.now() + 45_000,
    });
  }
  if (mode === "disconnected") {
    return new ExternalReferenceDisconnected({ message: "Fixture disconnected" });
  }
  if (mode === "unavailable") {
    return new ExternalReferenceUnavailable({ message: "Fixture unavailable" });
  }

  return new ExternalReferenceNotFound({ message: "Fixture inaccessible" });
};

const storyResolution = (mode: ReferenceStoryMode, details: ExternalReferenceDetails) => {
  if (mode === "fetching") return new Promise<ExternalReferenceDetails>(() => undefined);
  if (
    mode === "rateLimited" ||
    mode === "disconnected" ||
    mode === "unavailable" ||
    mode === "inaccessible"
  ) {
    return Promise.reject(storyFailure(mode));
  }

  return Promise.resolve(details);
};

export const createReferenceStoryAdapter = (
  mode: ReferenceStoryMode,
  details: ExternalReferenceDetails,
): ExternalReferenceAdapter => ({
  resolve: () => storyResolution(mode, details),
  requestRefresh: () => Promise.resolve(),
  settingsHref: () => "/settings/workspace/integrations",
  accountSettingsHref: () => "/settings/agents/connectors",
  scopeKey: () => `reference-story-${mode}`,
});

export const GRANOLA_STORY_SUMMARY = `## Decisions

- Composer fix ships today
  - Mobile drafts land first
  - Desktop follows next week
- Rollout order holds for the **web** client

## Open questions

1. Who signs the launch note
2. Whether the transcript stays private

> Nothing blocks the Friday cut.`;

export const GRANOLA_STORY_NOTE: GranolaReferenceDetails = {
  provider: "granola",
  identifier: "3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40",
  url: "https://notes.granola.ai/d/3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40",
  title: "Weekly product sync",
  description: GRANOLA_STORY_SUMMARY,
  calendarTitle: "Product weekly",
  folderNames: ["Product", "Leadership"],
  attendees: [
    { name: "Ada Lovelace", email: "ada@reintersect.com" },
    { name: "Grace Hopper", email: "grace@reintersect.com" },
    { name: "Alan Turing", email: "alan@acme.com" },
    { name: "Katherine Johnson", email: "katherine@acme.com" },
    { name: "Barbara Liskov", email: "barbara@acme.com" },
    { name: "Margaret Hamilton", email: "margaret@acme.com" },
    { name: "Donald Knuth", email: "donald@acme.com" },
  ],
  startedAt: "2026-09-18T09:00:00.000Z",
  durationMinutes: 45,
  transcriptAvailable: true,
};

export const GRANOLA_STORY_MEMBERS: readonly ReferenceMemberFixture[] = [
  {
    id: "member-ada",
    user: {
      email: "ada@reintersect.com",
      firstName: "Ada",
      image: null,
      lastName: "Lovelace",
      name: "Ada Lovelace",
    },
  },
  {
    id: "member-grace",
    user: {
      email: "grace@reintersect.com",
      firstName: "Grace",
      image: null,
      lastName: "Hopper",
      name: "Grace Hopper",
    },
  },
];

export const LINEAR_STORY_PROJECT: LinearProjectDetails = {
  provider: "linear",
  kind: "project",
  id: "9f2a1c",
  name: "Mobile reliability",
  url: "https://linear.app/example/project/mobile-reliability-9f2a1c",
  description: "Keep the composer usable on flaky connections, drafts included.",
  state: "started",
  progress: 0.42,
  lead: "Jordan Lee",
  startDate: "2026-09-01",
  targetDate: "2026-10-15",
  teams: ["Product", "Mobile"],
  issueCount: 18,
};

export const LINEAR_STORY_CYCLE: LinearCycleDetails = {
  provider: "linear",
  kind: "cycle",
  id: "c7b1f0a4-93d2-4f68-9a51-0d3e6c85b127",
  name: "Composer polish",
  number: 12,
  url: "https://linear.app/example/team/DEMO/cycle/12",
  startsAt: "2026-09-01T00:00:00.000Z",
  endsAt: "2026-09-15T00:00:00.000Z",
  progress: 0.6,
  team: "Product",
  issueCounts: { total: 20, completed: 12 },
};
