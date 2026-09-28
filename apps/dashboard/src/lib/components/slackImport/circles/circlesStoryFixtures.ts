import type { CircleDraftChannel, CircleDraftGroupSource } from "./types";

const members = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, index) => `U${String(index + offset).padStart(3, "0")}`);

const channel = (id: string, overrides: Partial<CircleDraftChannel> = {}): CircleDraftChannel => ({
  id,
  name: id,
  topic: "",
  purpose: "",
  memberSlackIds: [],
  groupId: null,
  skipReason: null,
  isPrivate: false,
  isGeneral: false,
  decision: overrides.groupId ? "keep" : "skip",
  proposedReason: null,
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
  },
  {
    id: "cgroupengineering00000001",
    name: "Engineering",
    emoji: "🛠️",
    isGeneral: false,
    proposedReason: "These three channels share most members and talk about the same releases.",
    teamId: null,
  },
  {
    id: "cgroupdesign0000000000001",
    name: "Design",
    emoji: "🎨",
    isGeneral: false,
    proposedReason: "Design reviews and critique happen in both channels.",
    teamId: null,
  },
  {
    id: "cgroupcustomers000000001",
    name: "Customers",
    emoji: "🤝",
    isGeneral: false,
    proposedReason: "Sales and support hand the same accounts back and forth.",
    teamId: null,
  },
];

const [general, engineering, design, customers] = STORY_GROUPS.map(({ id }) => id);

export const STORY_CHANNELS: readonly CircleDraftChannel[] = [
  channel("cchgeneral000000000000001", {
    name: "general",
    purpose: "Company wide announcements and questions.",
    memberSlackIds: members(17),
    groupId: general,
    isGeneral: true,
  }),
  channel("cchengineering00000000001", {
    name: "engineering",
    purpose: "Everything we build, ship and fix.",
    memberSlackIds: members(9),
    groupId: engineering,
  }),
  channel("cchdeploys000000000000001", {
    name: "deploys",
    memberSlackIds: members(6, 2),
    groupId: engineering,
  }),
  channel("cchincidents0000000000001", {
    name: "incidents",
    topic: "Status page first, then here.",
    memberSlackIds: members(8, 1),
    groupId: engineering,
  }),
  channel("cchdesign0000000000000001", {
    name: "design",
    purpose: "Work in progress, feedback and critique.",
    memberSlackIds: members(4, 9),
    groupId: design,
  }),
  channel("cchdesigncrit000000000001", {
    name: "design-crit",
    memberSlackIds: members(5, 9),
    groupId: design,
  }),
  channel("cchsales00000000000000001", {
    name: "sales",
    purpose: "Pipeline, calls and follow ups.",
    memberSlackIds: members(5, 12),
    groupId: customers,
  }),
  channel("cchsupport000000000000001", {
    name: "support-escalations",
    memberSlackIds: members(6, 10),
    groupId: customers,
  }),
  channel("cchlegalprivate0000000001", {
    name: "legal",
    memberSlackIds: members(3, 12),
    groupId: customers,
    isPrivate: true,
  }),
  channel("cchwatercooler00000000001", {
    name: "watercooler",
    memberSlackIds: members(11),
    skipReason: "user",
  }),
  channel("cchlaunch2023000000000001", {
    name: "launch-2023",
    memberSlackIds: members(7),
    skipReason: "archived",
  }),
  channel("cchgithubbot0000000000001", {
    name: "github-notifications",
    memberSlackIds: members(3),
    skipReason: "botFeed",
  }),
  channel("cchoffsite000000000000001", {
    name: "q3-offsite",
    memberSlackIds: members(12),
    skipReason: "empty",
  }),
];

const STORY_INCIDENT_FOLD = channel("cchincident22910000000001", {
  name: "incident-2291-checkout",
  memberSlackIds: members(6, 1),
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
    memberSlackIds: members(9, 2),
    groupId: engineering,
    decision: "fold",
    proposedReason: "The March payments outage and its postmortem.",
  }),
  channel("cchlaunch2023000000000001", {
    name: "launch-2023",
    memberSlackIds: members(7),
    groupId: customers,
    decision: "fold",
    proposedReason: "Archived after last year's launch. Sales and support ran it together.",
  }),
  channel("cchrfconboarding000000001", {
    name: "rfc-new-onboarding",
    memberSlackIds: members(4, 9),
    groupId: design,
    decision: "fold",
    proposedReason: null,
  }),
];

export const STORY_IMPORT_ID = "cslackimportstory00000001";
