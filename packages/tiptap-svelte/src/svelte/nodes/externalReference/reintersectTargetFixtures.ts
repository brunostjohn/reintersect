import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
import type {
  ReintersectCircleReferenceData,
  ReintersectPersonData,
  ReintersectStoryData,
  ReintersectStoryWaitingPersonData,
} from "./types";

export const FIXTURE_SELF_MEMBER_ID = "member-fixture";

const ORIGIN = "https://app.reintersect.com";

const LAST_ACTIVITY_AT = Date.parse("2026-10-24T09:30:00.000Z");

export const REINTERSECT_STORY_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "story",
  access: "full",
  identifier: "story_pricing",
  url: `${ORIGIN}/stories/story_pricing`,
  title: "Pricing launch",
  description: null,
  emoji: "🚀",
  phase: "doing",
  whereStands: "Seat pricing is agreed at $18; the pilot starts in October.",
  lastActivityAt: new Date(LAST_ACTIVITY_AT).toISOString(),
  dismissed: false,
  archived: false,
};

export const REINTERSECT_PERSON_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "person",
  access: "full",
  identifier: "member-grace",
  url: `${ORIGIN}/people/member-grace`,
  title: "Grace Hopper",
  description: null,
  memberId: "member-grace",
  subtitle: "Compiler lead",
};

export const REINTERSECT_CIRCLE_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "circle",
  access: "full",
  identifier: "eng",
  url: `${ORIGIN}/circles/eng`,
  title: "Engineering",
  description: "Where the platform team plans and ships.",
  circleId: "circle_eng",
  circleSlug: "eng",
  circleEmoji: "🧭",
  visibility: "private",
  external: false,
};

export const REINTERSECT_CIRCLE_EXTERNAL_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "circle",
  access: "full",
  identifier: "northwind",
  url: `${ORIGIN}/circles/northwind`,
  title: "Northwind pilot",
  description: "Shared with the Northwind team for the October pilot.",
  circleId: "circle_northwind",
  circleSlug: "northwind",
  circleEmoji: "🤝",
  visibility: "public",
  external: true,
};

export const REINTERSECT_STORY: ReintersectStoryData = {
  id: "story_pricing",
  emoji: "🚀",
  title: "Pricing launch",
  phase: "doing",
  phaseSetByPerson: false,
  whereStands: "Seat pricing is agreed at $18; the pilot starts in October.",
  lastActivityAt: LAST_ACTIVITY_AT,
  waitingOnMemberIds: [],
  waitingOnPersonIds: [],
  waitingOnProbablePersonIds: [],
  waitingOnLabel: null,
  dismissed: false,
  archived: false,
  mergedIntoStoryId: null,
  href: "/stories/story_pricing",
};

export const REINTERSECT_STORY_LONG: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  title:
    "Pricing and packaging for the self-serve launch, the partner tier and the annual plan discount",
  whereStands:
    "Seat pricing is agreed at $18 for the pilot, the partner tier waits on legal's review of the reseller terms, and the annual discount is still open between 15 and 20 percent while finance models churn for the first two quarters after launch.",
};

export const REINTERSECT_STORY_WAITING: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  phase: "waiting",
  phaseSetByPerson: true,
  waitingOnMemberIds: ["member-grace", "member-ada"],
};

export const REINTERSECT_DANA: ReintersectStoryWaitingPersonData = {
  id: "person-dana",
  name: "Dana Whitfield",
};

export const REINTERSECT_SAM: ReintersectStoryWaitingPersonData = {
  id: "person-sam",
  name: "Sam Lee",
};

export const REINTERSECT_STORY_WAITING_OUTSIDE: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  phase: "waiting",
  waitingOnPersonIds: [REINTERSECT_DANA.id, REINTERSECT_SAM.id],
  waitingOnProbablePersonIds: [REINTERSECT_SAM.id],
};

export const REINTERSECT_STORY_WAITING_PROBABLE: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  phase: "waiting",
  waitingOnPersonIds: [REINTERSECT_SAM.id],
  waitingOnProbablePersonIds: [REINTERSECT_SAM.id],
};

export const REINTERSECT_STORY_WAITING_MIXED: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  phase: "waiting",
  waitingOnMemberIds: ["member-grace"],
  waitingOnPersonIds: [REINTERSECT_DANA.id],
};

export const REINTERSECT_STORY_WAITING_ON_YOU: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  phase: "waiting",
  waitingOnMemberIds: [FIXTURE_SELF_MEMBER_ID],
};

export const REINTERSECT_STORY_DISMISSED: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  dismissed: true,
};

export const REINTERSECT_STORY_ARCHIVED: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  phase: "done",
  archived: true,
};

export const REINTERSECT_STORY_MOVED_TO: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  id: "story_launch",
  emoji: "🛫",
  title: "Self-serve launch",
  whereStands: "Pricing now lives here: $18 a seat for the pilot, the partner tier is still open.",
  href: "/stories/story_launch",
};

export const REINTERSECT_STORY_MERGED: ReintersectStoryData = {
  ...REINTERSECT_STORY,
  mergedIntoStoryId: REINTERSECT_STORY_MOVED_TO.id,
};

export const REINTERSECT_PERSON: ReintersectPersonData = {
  id: "member-grace",
  name: "Grace Hopper",
  shortName: "Grace",
  subtitle: "Compiler lead",
  imageUrl: undefined,
  imageSrcset: undefined,
  href: "/people/member-grace",
};

export const REINTERSECT_PERSON_LONG: ReintersectPersonData = {
  ...REINTERSECT_PERSON,
  name: "Grace Brewster Murray Hopper of the Eckert-Mauchly Computer Corporation",
  subtitle:
    "Compiler lead, COBOL working group, and the person who keeps the nanosecond wire in her desk drawer",
};

export const REINTERSECT_PERSON_NO_SUBTITLE: ReintersectPersonData = {
  ...REINTERSECT_PERSON,
  subtitle: null,
};

export const REINTERSECT_ADA: ReintersectPersonData = {
  id: "member-ada",
  name: "Ada Lovelace",
  shortName: "Ada",
  subtitle: "Analytical engines",
  imageUrl: undefined,
  imageSrcset: undefined,
  href: "/people/member-ada",
};

export const REINTERSECT_CIRCLE: ReintersectCircleReferenceData = {
  id: "circle_eng",
  slug: "eng",
  name: "Engineering",
  emoji: "🧭",
  description: "Where the platform team plans and ships.",
  visibility: "private",
  external: false,
  href: "/circles/eng",
};

export const REINTERSECT_CIRCLE_LONG: ReintersectCircleReferenceData = {
  ...REINTERSECT_CIRCLE,
  name: "Engineering, platform reliability and the on-call rotation for the mobile apps",
  description:
    "Where the platform team plans and ships. Incidents land here first, then move to their own conversation once someone owns them.\nWeekly planning happens on Tuesdays.",
};

export const REINTERSECT_CIRCLE_EXTERNAL: ReintersectCircleReferenceData = {
  ...REINTERSECT_CIRCLE,
  id: "circle_northwind",
  slug: "northwind",
  name: "Northwind pilot",
  emoji: "🤝",
  description: "Shared with the Northwind team for the October pilot.",
  visibility: "public",
  external: true,
  href: "/circles/northwind",
};
