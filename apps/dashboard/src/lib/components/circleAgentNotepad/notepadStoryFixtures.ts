// i18n-ignore-file: story fixture rows stand in for agent-written notes and member data
import type { CircleAgentNoteKind } from "@reintersect/effect/schema";
import { Array, Order, Schema } from "effect";

const MINUTE_MS = 60_000;

const HOUR_MS = 60 * MINUTE_MS;

const DAY_MS = 24 * HOUR_MS;

const STORY_NOW = Date.now();

export const STORY_NOTEPAD_ORG_ID = "organization-story";

interface StoryCreatedRow {
  readonly id: string;
  readonly createdAt: number;
}

const StoryPageArgs = Schema.Struct({
  limit: Schema.Number,
  dir: Schema.Literal("forward", "backward"),
  start: Schema.NullOr(Schema.Struct({ id: Schema.String, createdAt: Schema.Number })),
});

export const storyByCreation = Order.combine(
  Order.mapInput(Order.number, (row: StoryCreatedRow) => row.createdAt),
  Order.mapInput(Order.string, (row: StoryCreatedRow) => row.id),
);

export const storyCreatedAtPage = <TRow extends StoryCreatedRow>(
  rows: ReadonlyArray<TRow>,
  args: unknown,
) => {
  const { limit, dir, start } = Schema.decodeUnknownSync(StoryPageArgs)(args);
  const sorted = Array.sort(rows, storyByCreation);

  if (dir === "forward") {
    const after =
      start === null ? sorted : Array.filter(sorted, (row) => storyByCreation(row, start) > 0);

    return Array.take(after, limit);
  }

  const before =
    start === null ? sorted : Array.filter(sorted, (row) => storyByCreation(row, start) < 0);

  return Array.take(Array.reverse(before), limit);
};

export interface StoryNotepadCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly visibility: "public" | "private";
}

export const STORY_NOTEPAD_CIRCLES = {
  launch: {
    id: "cstorycirclelaunch",
    slug: "launch",
    name: "Launch",
    emoji: "🚀",
    visibility: "public",
  },
  billing: {
    id: "cstorycirclebilling",
    slug: "billing",
    name: "Billing",
    emoji: "💳",
    visibility: "public",
  },
  design: {
    id: "cstorycircledesign",
    slug: "design-systems",
    name: "Design systems",
    emoji: "🎛️",
    visibility: "private",
  },
} satisfies Record<string, StoryNotepadCircle>;

const storyPerson = (id: string, firstName: string, lastName: string) => ({
  id,
  user: {
    id: `user-${id}`,
    name: `${firstName} ${lastName}`,
    firstName,
    lastName,
    image: null,
    imageTransformedAt: null,
  },
});

export const STORY_NOTEPAD_PEOPLE = {
  ava: storyPerson("cstorymemberava", "Ava", "Chen"),
  noah: storyPerson("cstorymembernoah", "Noah", "Okafor"),
  priya: storyPerson("cstorymemberpriya", "Priya", "Raman"),
};

type StoryPerson = (typeof STORY_NOTEPAD_PEOPLE)[keyof typeof STORY_NOTEPAD_PEOPLE];

interface StoryNoteOptions {
  readonly id: string;
  readonly kind: CircleAgentNoteKind;
  readonly text: string;
  readonly circle: StoryNotepadCircle;
  readonly minutesAgo: number;
  readonly audience?: "circle" | "workspace";
  readonly askedBy?: StoryPerson;
  readonly editedBy?: StoryPerson;
  readonly untilDays?: number;
  readonly anchorPostId?: string;
}

export const storyNote = (options: StoryNoteOptions) => {
  const { circle, audience = "circle" } = options;
  const createdAt = STORY_NOW - options.minutesAgo * MINUTE_MS;
  const editedAt = options.editedBy ? createdAt + 10 * MINUTE_MS : null;

  return {
    id: options.id,
    organizationId: STORY_NOTEPAD_ORG_ID,
    audience,
    teamId: audience === "circle" ? circle.id : null,
    team: audience === "circle" ? circle : undefined,
    kind: options.kind,
    text: options.text,
    status: "active",
    doneAt: null,
    anchorPostId: options.anchorPostId ?? null,
    anchorTeamId: circle.id,
    anchorTeam: circle,
    anchorMemberId: null,
    anchorMember: undefined,
    expiresAt: options.untilDays === undefined ? null : STORY_NOW + options.untilDays * DAY_MS,
    requestedByMemberId: options.askedBy?.id ?? null,
    requestedByMember: options.askedBy,
    authorKind: options.editedBy ? "member" : "agent",
    authorMemberId: options.editedBy?.id ?? null,
    authorMember: options.editedBy,
    editedAt,
    createdAt,
    updatedAt: editedAt ?? createdAt,
  };
};

export type StoryNoteRow = ReturnType<typeof storyNote>;

export const STORY_SOURCE_CARDS = [
  {
    id: "cstorypostpricing",
    titleText: "Pricing page copy for the launch",
    team: STORY_NOTEPAD_CIRCLES.launch,
  },
  {
    id: "cstorypostwebhooks",
    titleText: "Stripe webhook retries are timing out",
    team: STORY_NOTEPAD_CIRCLES.billing,
  },
];

export const storyCircleNotes = (circle: StoryNotepadCircle) => [
  storyNote({
    id: "cstorynotepricing",
    kind: "hunch",
    text: "Pricing page copy is likely to slip past Friday. Ava is still waiting on legal.",
    circle,
    minutesAgo: 40,
    anchorPostId: "cstorypostpricing",
  }),
  storyNote({
    id: "cstorynotewebhooks",
    kind: "followUp",
    text: "Check back with Noah on the Stripe webhook retries once the fix ships.",
    circle,
    minutesAgo: 3 * 60,
    askedBy: STORY_NOTEPAD_PEOPLE.noah,
    untilDays: 5,
    anchorPostId: "cstorypostwebhooks",
  }),
  storyNote({
    id: "cstorynotedeploys",
    kind: "instruction",
    text: "Answer deploy questions here without waiting to be asked.",
    circle,
    minutesAgo: 26 * 60,
    askedBy: STORY_NOTEPAD_PEOPLE.priya,
  }),
  storyNote({
    id: "cstorynotedate",
    kind: "fact",
    text: "Launch date is November 4. The press embargo lifts at 9:00 AM Pacific.",
    circle,
    audience: "workspace",
    minutesAgo: 2 * 24 * 60,
    editedBy: STORY_NOTEPAD_PEOPLE.ava,
  }),
  storyNote({
    id: "cstorynoteappstore",
    kind: "watching",
    text: "Waiting on the App Store review before anyone announces the mobile app.",
    circle,
    minutesAgo: 3 * 24 * 60,
  }),
  storyNote({
    id: "cstorynotephones",
    kind: "preference",
    text: "Keep launch updates short. Most of the team reads them on their phones between meetings.",
    circle,
    minutesAgo: 6 * 24 * 60,
  }),
];

export const storyOlderCircleNotes = (circle: StoryNotepadCircle) => [
  storyNote({
    id: "cstorynotedemos",
    kind: "fact",
    text: "Sprint demos move to Wednesdays starting next week.",
    circle,
    minutesAgo: 8 * 24 * 60,
  }),
  storyNote({
    id: "cstorynotecustomers",
    kind: "preference",
    text: "Write customer names as initials when quoting support tickets here.",
    circle,
    minutesAgo: 9 * 24 * 60,
    askedBy: STORY_NOTEPAD_PEOPLE.priya,
  }),
  storyNote({
    id: "cstorynoteleave",
    kind: "followUp",
    text: "Noah is out until the 14th. Send billing questions to Ava until he's back.",
    circle,
    minutesAgo: 10 * 24 * 60,
    untilDays: 4,
  }),
  storyNote({
    id: "cstorynotescreens",
    kind: "hunch",
    text: "Reviews go faster when people post screenshots instead of long write-ups.",
    circle,
    minutesAgo: 12 * 24 * 60,
  }),
];

export const STORY_WORKSPACE_NOTES = [
  storyNote({
    id: "cstorynotethanksgiving",
    kind: "fact",
    text: "The office is closed November 27 and 28. Nobody expects replies those days.",
    circle: STORY_NOTEPAD_CIRCLES.launch,
    audience: "workspace",
    minutesAgo: 25,
    untilDays: 36,
  }),
  storyNote({
    id: "cstorynoteinvoices",
    kind: "followUp",
    text: "Find out whether annual invoices need a purchase order field before the next billing run.",
    circle: STORY_NOTEPAD_CIRCLES.billing,
    audience: "workspace",
    minutesAgo: 90,
    askedBy: STORY_NOTEPAD_PEOPLE.ava,
    untilDays: 12,
    anchorPostId: "cstorypostwebhooks",
  }),
  storyNote({
    id: "cstorynotebooks",
    kind: "fact",
    text: "Finance closes the books on the third business day of each month.",
    circle: STORY_NOTEPAD_CIRCLES.billing,
    audience: "workspace",
    minutesAgo: 26 * 60,
    editedBy: STORY_NOTEPAD_PEOPLE.noah,
  }),
  storyNote({
    id: "cstorynotetokens",
    kind: "fact",
    text: "Spacing tokens moved to a 4px base last week. Older components still use the 6px scale.",
    circle: STORY_NOTEPAD_CIRCLES.design,
    audience: "workspace",
    minutesAgo: 8 * 24 * 60,
  }),
  storyNote({
    id: "cstorynoteupdates",
    kind: "preference",
    text: "Most of the company reads updates on their phones, so keep summaries to a few lines.",
    circle: STORY_NOTEPAD_CIRCLES.launch,
    audience: "workspace",
    minutesAgo: 15 * 24 * 60,
  }),
];

const CROWD_KINDS: ReadonlyArray<CircleAgentNoteKind> = [
  "watching",
  "hunch",
  "followUp",
  "fact",
  "preference",
];

const CROWD_CIRCLES = [
  STORY_NOTEPAD_CIRCLES.launch,
  STORY_NOTEPAD_CIRCLES.billing,
  STORY_NOTEPAD_CIRCLES.design,
];

export const storyWorkspaceCrowdNotes = (count: number) =>
  Array.makeBy(count, (index) =>
    storyNote({
      id: `cstorycrowdnote${index}`,
      kind: CROWD_KINDS[index % CROWD_KINDS.length] ?? "fact",
      text: `Note ${index + 1}: the weekly sync moved, and the team wants the agenda posted a day ahead.`,
      circle: CROWD_CIRCLES[index % CROWD_CIRCLES.length] ?? STORY_NOTEPAD_CIRCLES.launch,
      audience: "workspace",
      minutesAgo: index * 47,
      askedBy: index % 4 === 0 ? STORY_NOTEPAD_PEOPLE.priya : undefined,
    }),
  );

interface StoryRoutineOptions {
  readonly id: string;
  readonly title: string;
  readonly circle: StoryNotepadCircle;
  readonly weekdays?: ReadonlyArray<number>;
  readonly monthDay?: number;
  readonly minuteOfDay: number;
  readonly timeZone: string;
  readonly createdBy?: StoryPerson;
  readonly paused?: boolean;
  readonly daysAgo: number;
}

const storyRoutine = (options: StoryRoutineOptions) => {
  const createdAt = STORY_NOW - options.daysAgo * DAY_MS;

  return {
    id: options.id,
    organizationId: STORY_NOTEPAD_ORG_ID,
    teamId: options.circle.id,
    team: options.circle,
    title: options.title,
    instruction: options.title,
    weekdays: options.weekdays ?? [],
    monthDay: options.monthDay ?? null,
    minuteOfDay: options.minuteOfDay,
    timeZone: options.timeZone,
    status: options.paused ? "paused" : "active",
    pausedReason: options.paused ? "circleShared" : null,
    nextRunAt: options.paused ? null : STORY_NOW + 2 * DAY_MS,
    lastRunAt: null,
    lastPostedAt: null,
    runCount: 0,
    createdByMemberId: options.createdBy?.id ?? null,
    createdByMember: options.createdBy,
    createdAt,
    updatedAt: createdAt,
  };
};

export type StoryRoutineRow = ReturnType<typeof storyRoutine>;

export const storyCircleRoutines = (circle: StoryNotepadCircle) => [
  storyRoutine({
    id: "cstoryroutineshipped",
    title: "Share what shipped this week",
    circle,
    weekdays: [5],
    minuteOfDay: 16 * 60,
    timeZone: "Europe/London",
    createdBy: STORY_NOTEPAD_PEOPLE.ava,
    daysAgo: 20,
  }),
  storyRoutine({
    id: "cstoryroutinestandup",
    title: "Open questions before standup",
    circle,
    weekdays: [1, 2, 3, 4, 5],
    minuteOfDay: 9 * 60,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    daysAgo: 14,
  }),
  storyRoutine({
    id: "cstoryroutinemetrics",
    title: "Monthly launch metrics",
    circle,
    monthDay: 1,
    minuteOfDay: 10 * 60,
    timeZone: "America/New_York",
    createdBy: STORY_NOTEPAD_PEOPLE.noah,
    paused: true,
    daysAgo: 9,
  }),
];

interface StoryWatchOptions {
  readonly id: string;
  readonly topic: string;
  readonly circle: StoryNotepadCircle;
  readonly lastHitHoursAgo?: number;
  readonly createdBy?: StoryPerson;
  readonly daysAgo: number;
}

const storyWatch = (options: StoryWatchOptions) => {
  const createdAt = STORY_NOW - options.daysAgo * DAY_MS;

  return {
    id: options.id,
    organizationId: STORY_NOTEPAD_ORG_ID,
    teamId: options.circle.id,
    team: options.circle,
    topic: options.topic,
    description: options.topic,
    terms: [],
    status: "active",
    pausedReason: null,
    lastHitAt:
      options.lastHitHoursAgo === undefined ? null : STORY_NOW - options.lastHitHoursAgo * HOUR_MS,
    hitCount: options.lastHitHoursAgo === undefined ? 0 : 3,
    createdByMemberId: options.createdBy?.id ?? null,
    createdByMember: options.createdBy,
    createdAt,
    updatedAt: createdAt,
  };
};

export type StoryWatchRow = ReturnType<typeof storyWatch>;

export const storyCircleWatches = (circle: StoryNotepadCircle) => [
  storyWatch({
    id: "cstorywatchbilling",
    topic: "Billing questions from customers",
    circle,
    lastHitHoursAgo: 2,
    createdBy: STORY_NOTEPAD_PEOPLE.noah,
    daysAgo: 11,
  }),
  storyWatch({
    id: "cstorywatchchurn",
    topic: "Churn risk in enterprise accounts",
    circle,
    createdBy: STORY_NOTEPAD_PEOPLE.priya,
    daysAgo: 4,
  }),
];

export const storyExtraCircleRoutines = (circle: StoryNotepadCircle) => [
  storyRoutine({
    id: "cstoryroutineretro",
    title: "Collect topics for the retro",
    circle,
    weekdays: [4],
    minuteOfDay: 15 * 60,
    timeZone: "Europe/London",
    createdBy: STORY_NOTEPAD_PEOPLE.priya,
    daysAgo: 6,
  }),
  storyRoutine({
    id: "cstoryroutinereleases",
    title: "Summarize this week's release notes",
    circle,
    weekdays: [1],
    minuteOfDay: 11 * 60,
    timeZone: "America/Los_Angeles",
    createdBy: STORY_NOTEPAD_PEOPLE.ava,
    daysAgo: 3,
  }),
];

export const storyExtraCircleWatches = (circle: StoryNotepadCircle) => [
  storyWatch({
    id: "cstorywatchoutage",
    topic: "Outage reports from support",
    circle,
    lastHitHoursAgo: 20,
    createdBy: STORY_NOTEPAD_PEOPLE.noah,
    daysAgo: 2,
  }),
];
