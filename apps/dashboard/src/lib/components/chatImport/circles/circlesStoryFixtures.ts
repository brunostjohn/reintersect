import type { CircleDraftChannel, CircleDraftGroupSource } from "./types";
import { CHAT_IMPORT_FOLDS_MAX } from "@reintersect/zero";

const members = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, index) => `U${String(index + offset).padStart(3, "0")}`);

export const STORY_WINDOW_DAYS = 90;

const channel = (id: string, overrides: Partial<CircleDraftChannel> = {}): CircleDraftChannel => ({
  id,
  sourceChannelId: id,
  sourceParentId: null,
  kind: "text",
  name: id,
  categoryName: null,
  postCount: null,
  topic: "",
  purpose: "",
  memberSourceIds: [],
  groupId: null,
  skipReason: null,
  isPrivate: false,
  isGeneral: false,
  decision: overrides.groupId ? "keep" : "skip",
  proposedReason: null,
  needsReview: false,
  membersUnknown: false,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSince: null,
  newestMessageAt: null,
  recentMessageCount: null,
  activeDaysInWindow: null,
  activityProbedAt: null,
  sharedWithTeamIds: [],
  ...overrides,
});

export const STORY_GROUPS: readonly CircleDraftGroupSource[] = [
  {
    id: "cgroupgeneral000000000001",
    name: "General",
    emoji: "🌀",
    isGeneral: true,
    proposedReason: null,
    teamId: "cteamgeneral0000000000001",
    createVisibility: null,
  },
  {
    id: "cgroupengineering00000001",
    name: "Engineering",
    emoji: "🛠️",
    isGeneral: false,
    proposedReason: "These three channels share most members and talk about the same releases.",
    teamId: null,
    createVisibility: null,
  },
  {
    id: "cgroupdesign0000000000001",
    name: "Design",
    emoji: "🎨",
    isGeneral: false,
    proposedReason: "Design reviews and critique happen in both channels.",
    teamId: null,
    createVisibility: null,
  },
  {
    id: "cgroupcustomers000000001",
    name: "Customers",
    emoji: "🤝",
    isGeneral: false,
    proposedReason: "Sales and support hand the same accounts back and forth.",
    teamId: null,
    createVisibility: null,
  },
];

const [general, engineering, design, customers] = STORY_GROUPS.map(({ id }) => id);

export const STORY_CHANNELS: readonly CircleDraftChannel[] = [
  channel("cchgeneral000000000000001", {
    name: "general",
    purpose: "Company wide announcements and questions.",
    memberSourceIds: members(17),
    groupId: general,
    isGeneral: true,
  }),
  channel("cchengineering00000000001", {
    name: "engineering",
    purpose: "Everything we build, ship and fix.",
    memberSourceIds: members(9),
    groupId: engineering,
  }),
  channel("cchdeploys000000000000001", {
    name: "deploys",
    memberSourceIds: members(6, 2),
    groupId: engineering,
  }),
  channel("cchincidents0000000000001", {
    name: "incidents",
    topic: "Status page first, then here.",
    memberSourceIds: members(8, 1),
    groupId: engineering,
  }),
  channel("cchdesign0000000000000001", {
    name: "design",
    purpose: "Work in progress, feedback and critique.",
    memberSourceIds: members(4, 9),
    groupId: design,
  }),
  channel("cchdesigncrit000000000001", {
    name: "design-crit",
    memberSourceIds: members(5, 9),
    groupId: design,
  }),
  channel("cchsales00000000000000001", {
    name: "sales",
    purpose: "Pipeline, calls and follow ups.",
    memberSourceIds: members(5, 12),
    groupId: customers,
  }),
  channel("cchsupport000000000000001", {
    name: "support-escalations",
    memberSourceIds: members(6, 10),
    groupId: customers,
  }),
  channel("cchlegalprivate0000000001", {
    name: "legal",
    memberSourceIds: members(3, 12),
    groupId: customers,
    isPrivate: true,
    needsReview: true,
  }),
  channel("cchwatercooler00000000001", {
    name: "watercooler",
    memberSourceIds: members(11),
    skipReason: "user",
  }),
  channel("cchlaunch2023000000000001", {
    name: "launch-2023",
    memberSourceIds: members(7),
    skipReason: "archived",
  }),
  channel("cchgithubbot0000000000001", {
    name: "github-notifications",
    memberSourceIds: members(3),
    skipReason: "botFeed",
    sampledMessageCount: 40,
    botMessageCount: 39,
    humanAuthorCount: 1,
    botNames: ["GitHub"],
  }),
  channel("cchoffsite000000000000001", {
    name: "q3-offsite",
    memberSourceIds: members(12),
    skipReason: "empty",
  }),
];

export const STORY_EXEC_CHANNEL_ID = "cchexecprivate00000000001";

export const STORY_PRIVATE_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS,
  channel(STORY_EXEC_CHANNEL_ID, {
    name: "exec",
    memberSourceIds: members(3, 12),
    isPrivate: true,
    skipReason: "user",
  }),
];

const ACME_LAUNCH_GROUP = "cgroupacmelaunch00000001";

export const STORY_SHARED_GROUPS: readonly CircleDraftGroupSource[] = [
  ...STORY_GROUPS,
  {
    id: ACME_LAUNCH_GROUP,
    name: "Acme launch",
    emoji: "🚀",
    isGeneral: false,
    proposedReason: "Shared with another company, so it keeps a circle of its own.",
    teamId: null,
    createVisibility: null,
  },
];

export const STORY_SHARED_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS,
  channel("cchextacme000000000000001", {
    name: "ext-acme-launch",
    purpose: "Launch planning with the Acme team.",
    memberSourceIds: members(6, 12),
    groupId: ACME_LAUNCH_GROUP,
    sharedWithTeamIds: ["TACME"],
  }),
  channel("cchextglobex0000000000001", {
    name: "ext-globex-support",
    purpose: "Escalations from the Globex support team.",
    memberSourceIds: members(5, 10),
    groupId: customers,
    sharedWithTeamIds: ["TGLOBEX"],
  }),
  channel("cchextinitech00000000001", {
    name: "ext-initech-pilot",
    memberSourceIds: members(3, 12),
    skipReason: "user",
    sharedWithTeamIds: ["TINITECH"],
  }),
];

const STORY_INCIDENT_FOLD = channel("cchincident22910000000001", {
  name: "incident-2291-checkout",
  memberSourceIds: members(6, 1),
  groupId: engineering,
  decision: "fold",
  proposedReason: "A two day checkout incident, from the first alert to the fix.",
});

export const STORY_ONE_FOLD_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS,
  STORY_INCIDENT_FOLD,
];

export const STORY_FOLDED_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS.filter((source) => source.name !== "launch-2023"),
  STORY_INCIDENT_FOLD,
  channel("cchsev1payments0000000001", {
    name: "sev1-payments-outage",
    memberSourceIds: members(9, 2),
    groupId: engineering,
    decision: "fold",
    proposedReason: "The March payments outage and its postmortem.",
  }),
  channel("cchlaunch2023000000000001", {
    name: "launch-2023",
    memberSourceIds: members(7),
    groupId: customers,
    decision: "fold",
    proposedReason: "Archived after last year's launch. Sales and support ran it together.",
  }),
  channel("cchrfconboarding000000001", {
    name: "rfc-new-onboarding",
    memberSourceIds: members(4, 9),
    groupId: design,
    decision: "fold",
    proposedReason: null,
  }),
];

const WRITTEN_IN = { sampledMessageCount: 40, botMessageCount: 9, humanAuthorCount: 6 } as const;

export const STORY_PEOPLE_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS,
  channel("cchaskengineering00000001", {
    name: "ask-engineering",
    memberSourceIds: members(8, 1),
    skipReason: "botFeed",
    botNames: ["PagerDuty"],
    ...WRITTEN_IN,
  }),
  channel("cchdailystandup0000000001", {
    name: "daily-standup",
    memberSourceIds: members(4, 13),
    skipReason: "botFeed",
    botNames: ["Geekbot"],
    ...WRITTEN_IN,
  }),
];

export const STORY_IMPORT_ID = "cslackimportstory00000001";

const STORY_PROBED_AT = Date.UTC(2026, 8, 24, 9, 30);

const STORY_COVERED_SINCE = Date.UTC(2025, 0, 1);

const INACTIVE_PREFIXES = ["proj", "client", "temp", "event", "team", "launch"] as const;

const STORY_WORDS = ["atlas", "birch", "cedar", "delta", "ember", "fjord", "grove", "harbor"];

const inactiveChannel = (index: number) =>
  channel(`cchinactive${String(index).padStart(14, "0")}`, {
    name: `${INACTIVE_PREFIXES[index % INACTIVE_PREFIXES.length]}-${STORY_WORDS[index % STORY_WORDS.length]}-${index + 1}`,
    memberSourceIds: members(1 + (index % 4), index % 9),
    skipReason: "inactive",
    recentMessageCount: 0,
    activityCoveredSince: STORY_COVERED_SINCE,
    newestMessageAt: index % 3 === 0 ? null : Date.UTC(2025, index % 12, 1 + (index % 27)),
  });

export const STORY_INACTIVE_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS,
  ...Array.from({ length: 450 }, (_, index) => inactiveChannel(index)),
];

const probed = (source: CircleDraftChannel, recentMessageCount: number | null) => ({
  ...source,
  recentMessageCount,
  activityCoveredSince: STORY_COVERED_SINCE,
  activityProbedAt: STORY_PROBED_AT,
});

const INACTIVE_PROBED_NAMES = ["deploys", "design-crit", "legal"];

export const STORY_PROBED_CHANNELS: readonly CircleDraftChannel[] = STORY_CHANNELS.map((source) =>
  source.groupId === null
    ? source
    : probed(source, INACTIVE_PROBED_NAMES.includes(source.name) ? 0 : 40 + source.name.length),
);

const EXTRA_GROUP_COUNT = 203;

const extraGroupId = (index: number) => `cgroupextra${String(index).padStart(14, "0")}`;

const EXTRA_GROUPS: readonly CircleDraftGroupSource[] = Array.from(
  { length: EXTRA_GROUP_COUNT },
  (_, index) => ({
    id: extraGroupId(index),
    name: `Project ${STORY_WORDS[index % STORY_WORDS.length]} ${index + 1}`,
    emoji: "💬",
    isGeneral: false,
    proposedReason: null,
    teamId: null,
    createVisibility: null,
  }),
);

export const STORY_OVER_LIMIT_GROUPS: readonly CircleDraftGroupSource[] = [
  ...STORY_GROUPS,
  ...EXTRA_GROUPS,
];

export const STORY_OVER_LIMIT_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_CHANNELS,
  ...EXTRA_GROUPS.map(({ id }, index) =>
    channel(`cchextra${String(index).padStart(17, "0")}`, {
      name: `project-${STORY_WORDS[index % STORY_WORDS.length]}-${index + 1}`,
      memberSourceIds: members(3, index % 9),
      groupId: id,
    }),
  ),
];

const EXTRA_FOLD_COUNT =
  CHAT_IMPORT_FOLDS_MAX +
  1 -
  STORY_FOLDED_CHANNELS.filter(({ decision }) => decision === "fold").length;

export const STORY_FOLD_LIMIT_CHANNELS: readonly CircleDraftChannel[] = [
  ...STORY_FOLDED_CHANNELS,
  ...Array.from({ length: EXTRA_FOLD_COUNT }, (_, index) =>
    channel(`cchincidentx${String(index).padStart(13, "0")}`, {
      name: `incident-${index + 3000}`,
      memberSourceIds: members(4, index % 9),
      groupId: engineering,
      decision: "fold",
    }),
  ),
];
