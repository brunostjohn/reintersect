import type { SeedPerson } from "./people";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { DEFAULT_HISTORY_DAYS } from "./calibration";
import { workspacePeople } from "./people";

export interface ScriptPick {
  readonly scriptId: string;
  readonly cast?: Readonly<Record<string, string>>;
  readonly live?: boolean;
  readonly nowAtMs?: number;
  readonly endsHoursAgo?: number;
  readonly part?: string;
  readonly group?: string;
}

export interface CircleSpec {
  readonly key: string;
  readonly name: string;
  readonly emoji: string;
  readonly visibility: "public" | "private";
  readonly everyone: boolean;
  readonly newMembersJoin?: boolean;
  readonly picks: ReadonlyArray<ScriptPick>;
  readonly owner: string;
  readonly away: ReadonlyArray<string>;
  readonly peeking: ReadonlyArray<string>;
}

export interface AgentChatSpec {
  readonly personKey: string;
  readonly conversations: number;
}

export interface SeedProfile {
  readonly orgId: string;
  readonly idPrefix: string;
  readonly slugPrefix: string;
  readonly days: number;
  readonly seed: number;
  readonly people: ReadonlyArray<SeedPerson>;
  readonly circles: ReadonlyArray<CircleSpec>;
  readonly dmPairs: ReadonlyArray<readonly [string, string]>;
  readonly agentChats: ReadonlyArray<AgentChatSpec>;
  readonly pins: { readonly [personKey: string]: ReadonlyArray<string> };
  readonly visitHoursAgo: {
    readonly [personKey: string]: { readonly [circleKey: string]: number };
  };
}

const LAUNCH = "launch-week-tangle";
const ACKS = "acks-and-turn-taking";
const RUN = "run-to-done";
const NEARBY = "same-people-nearby-topics";
const STUCK = "stuck-agreed";
const WAITING = "waiting-on-kai";
const REOPENED = "reopened-decision";
const TWO_CIRCLES = "same-topic-two-circles";
const CALL = "call-mid-conversation";
const SMALLTALK = "smalltalk-friday";
const PASTE = "long-paste-and-gallery";
const STORM = "correction-storm";

export const CORPUS_SCRIPT_IDS = [
  LAUNCH,
  ACKS,
  RUN,
  NEARBY,
  STUCK,
  WAITING,
  REOPENED,
  CALL,
  SMALLTALK,
  PASTE,
  STORM,
] as const;

type CircleOptions = Pick<CircleSpec, "key" | "name" | "emoji" | "picks"> &
  Partial<
    Pick<CircleSpec, "visibility" | "everyone" | "newMembersJoin" | "owner" | "away" | "peeking">
  >;

const circle = ({
  visibility = "public",
  everyone = false,
  owner = "bruno",
  away = [],
  peeking = [],
  ...spec
}: CircleOptions): CircleSpec => ({
  ...spec,
  visibility,
  everyone,
  owner,
  away,
  peeking,
});

export const DEFAULT_CIRCLES: ReadonlyArray<CircleSpec> = [
  circle({
    key: "general",
    name: "General",
    emoji: "💬",
    everyone: true,
    picks: [
      { scriptId: SMALLTALK, live: true },
      { scriptId: NEARBY },
      { scriptId: LAUNCH },
      { scriptId: PASTE },
    ],
  }),
  circle({
    key: "engineering",
    name: "Engineering",
    emoji: "🛠️",
    picks: [
      { scriptId: ACKS, live: true },
      { scriptId: LAUNCH },
      { scriptId: STORM },
      { scriptId: RUN },
      { scriptId: TWO_CIRCLES, part: "eng", group: "two-circles", cast: { kai: "bruno" } },
    ],
  }),
  circle({
    key: "launch",
    name: "Launch",
    emoji: "🚀",
    picks: [
      { scriptId: LAUNCH, live: true, cast: { ada: "bruno" } },
      { scriptId: CALL },
      { scriptId: SMALLTALK },
    ],
  }),
  circle({
    key: "product",
    name: "Product",
    emoji: "🧭",
    newMembersJoin: true,
    picks: [{ scriptId: RUN }, { scriptId: REOPENED }, { scriptId: ACKS }],
  }),
  circle({
    key: "platform",
    name: "Platform",
    emoji: "🧱",
    picks: [
      { scriptId: STUCK, endsHoursAgo: 6, cast: { ada: "bruno" } },
      { scriptId: REOPENED, cast: { kai: "fabia" } },
      { scriptId: STORM },
    ],
  }),
  circle({
    key: "backend",
    name: "Backend",
    emoji: "🗄️",
    picks: [
      { scriptId: WAITING, nowAtMs: 2 * 3_600_000, cast: { kai: "bruno" } },
      { scriptId: RUN },
      { scriptId: NEARBY },
    ],
  }),
  circle({
    key: "design",
    name: "Design and product",
    emoji: "🎨",
    owner: "fabia",
    peeking: ["bruno"],
    away: ["austin"],
    picks: [{ scriptId: PASTE }, { scriptId: ACKS }],
  }),
  circle({
    key: "growth",
    name: "Growth",
    emoji: "📈",
    away: ["bruno", "austin"],
    picks: [{ scriptId: NEARBY }, { scriptId: STUCK }],
  }),
  circle({
    key: "ops",
    name: "Ops",
    emoji: "🧰",
    away: ["bruno", "fabia"],
    picks: [{ scriptId: STORM }, { scriptId: WAITING }],
  }),
  circle({
    key: "partners",
    name: "Design partners",
    emoji: "🤝",
    away: ["fabia"],
    picks: [{ scriptId: CALL, cast: { mira: "bruno" } }, { scriptId: PASTE }],
  }),
  circle({
    key: "leadership",
    name: "Leadership",
    emoji: "🔒",
    visibility: "private",
    picks: [
      { scriptId: TWO_CIRCLES, part: "leadership", group: "two-circles", cast: { kai: "bruno" } },
      { scriptId: STUCK, cast: { theo: "bruno" } },
    ],
  }),
];

export const DEFAULT_DM_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["bruno", "fabia"],
  ["bruno", "kai"],
  ["bruno", "mira"],
  ["bruno", "juno"],
  ["fabia", "austin"],
  ["fabia", "ada"],
  ["fabia", "noor"],
  ["austin", "theo"],
  ["austin", "juno"],
  ["ada", "kai"],
  ["mira", "theo"],
  ["juno", "noor"],
  ["kai", "theo"],
  ["ada", "mira"],
];

export const DEFAULT_AGENT_CHATS: ReadonlyArray<AgentChatSpec> = [
  { personKey: "bruno", conversations: 30 },
  { personKey: "austin", conversations: 12 },
  { personKey: "fabia", conversations: 5 },
  { personKey: "kai", conversations: 3 },
  { personKey: "mira", conversations: 2 },
];

export const DEFAULT_PINS = { bruno: ["launch", "engineering", "platform"] };

export const DEFAULT_VISIT_HOURS_AGO = {
  bruno: {
    engineering: 0.1,
    general: 0.3,
    launch: 1.5,
    backend: 2.5,
    platform: 26,
    partners: 50,
    design: 60,
    leadership: 90,
    product: 140,
  },
};

export const defaultProfile = (): SeedProfile => ({
  orgId: REINTERSECT_ORG_ID,
  idPrefix: "rs",
  slugPrefix: "",
  days: DEFAULT_HISTORY_DAYS,
  seed: 20_261_011,
  people: workspacePeople(),
  circles: DEFAULT_CIRCLES,
  dmPairs: DEFAULT_DM_PAIRS,
  agentChats: DEFAULT_AGENT_CHATS,
  pins: DEFAULT_PINS,
  visitHoursAgo: DEFAULT_VISIT_HOURS_AGO,
});
