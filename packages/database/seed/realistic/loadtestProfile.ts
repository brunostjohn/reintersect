import type { CircleSpec, ScriptPick, SeedProfile } from "./profile";
import { Array, Option } from "effect";
import { LOADTEST_HISTORY_DAYS } from "./calibration";
import { seedId } from "./ids";
import { loadtestPeople, speakingPeople } from "./people";
import { CORPUS_SCRIPT_IDS, DEFAULT_CIRCLES } from "./profile";

export const LOADTEST_ID_PREFIX = "lc";
export const LOADTEST_ORG_SLUG = "loadtest-chat";
export const LOADTEST_ORG_ID = seedId(LOADTEST_ID_PREFIX, "organization");

const EXTRA_CIRCLES = [
  ["mobile", "Mobile", "📱"],
  ["infra", "Infra", "🏗️"],
  ["support", "Support", "🛟"],
  ["sales", "Sales", "💼"],
  ["marketing", "Marketing", "📣"],
  ["data", "Data", "📊"],
  ["security", "Security", "🛡️"],
  ["finance", "Finance", "💶"],
  ["hiring", "Hiring", "🧑‍💼"],
  ["docs", "Docs", "📚"],
  ["partnerships", "Partnerships", "🤝"],
  ["research", "Research", "🔬"],
] as const;

const BUSY_CIRCLES = 4;
const MIDDLE_CIRCLES = 9;
const BUSY_PICKS = 8;
const MIDDLE_PICKS = 4;
const QUIET_PICKS = 2;
const PINNED_RANKS = [1, 2, 3] as const;
const DRIFT_EVERY = 3;

export interface LoadtestOptions {
  readonly scale: number;
  readonly days: number;
  readonly circles: number;
  readonly members: number;
  readonly seed: number;
}

export const DEFAULT_LOADTEST_OPTIONS: LoadtestOptions = {
  scale: 1,
  days: LOADTEST_HISTORY_DAYS,
  circles: 23,
  members: 16,
  seed: 20_261_090,
};

const basePicks = (rank: number) => {
  if (rank < BUSY_CIRCLES) return BUSY_PICKS;
  if (rank < BUSY_CIRCLES + MIDDLE_CIRCLES) return MIDDLE_PICKS;

  return QUIET_PICKS;
};

interface PicksOptions {
  readonly rank: number;
  readonly scale: number;
  readonly offset: number;
}

const picksFor = ({ rank, scale, offset }: PicksOptions) =>
  Array.map(
    Array.range(0, Math.max(1, Math.round(basePicks(rank) * scale)) - 1),
    (index): ScriptPick => ({
      scriptId:
        CORPUS_SCRIPT_IDS[(offset + index) % CORPUS_SCRIPT_IDS.length] ?? CORPUS_SCRIPT_IDS[0],
    }),
  );

const quietRole = (rank: number, visibility: CircleSpec["visibility"]) => {
  const quiet = rank >= BUSY_CIRCLES + MIDDLE_CIRCLES;
  const slot = rank % DRIFT_EVERY;

  if (quiet && slot === 0) return { owner: "bruno", away: ["bruno"], peeking: [] };
  if (quiet && slot === 1 && visibility === "public") {
    return { owner: "fabia", away: [], peeking: ["bruno"] };
  }

  return { owner: "bruno", away: [], peeking: [] };
};

const circleSpecs = ({ circles, scale }: LoadtestOptions) => {
  const named = [
    ...Array.map(DEFAULT_CIRCLES, ({ key, name, emoji, visibility }) => ({
      key,
      name,
      emoji,
      visibility,
    })),
    ...Array.map(EXTRA_CIRCLES, ([key, name, emoji]) => ({
      key,
      name,
      emoji,
      visibility: "public" as const,
    })),
  ];

  return Array.map(Array.range(0, Math.max(1, circles) - 1), (rank): CircleSpec => {
    const template = Option.getOrThrow(Array.get(named, rank % named.length));
    const round = Math.floor(rank / named.length);

    return {
      key: round === 0 ? template.key : `${template.key}-${round + 1}`,
      name: round === 0 ? template.name : `${template.name} ${round + 1}`,
      emoji: template.emoji,
      visibility: template.visibility,
      everyone: rank === 0,
      picks: picksFor({ rank, scale, offset: rank * 3 }),
      ...quietRole(rank, template.visibility),
    };
  });
};

const AGENT_CHATS_PER_PERSON: { readonly [personKey: string]: number } = {
  bruno: 124,
  austin: 40,
  fabia: 12,
};
const AGENT_CHATS_OTHERWISE = 5;

export const loadtestProfile = (options: LoadtestOptions): SeedProfile => {
  const people = loadtestPeople({ prefix: LOADTEST_ID_PREFIX, members: options.members });
  const speakers = speakingPeople(people);
  const circles = circleSpecs(options);

  return {
    orgId: LOADTEST_ORG_ID,
    idPrefix: LOADTEST_ID_PREFIX,
    slugPrefix: "",
    days: options.days,
    seed: options.seed,
    people,
    circles,
    pins: {
      bruno: Array.filterMap(PINNED_RANKS, (rank) =>
        Option.map(Array.get(circles, rank), ({ key }) => key),
      ),
    },
    visitHoursAgo: {},
    dmPairs: Array.flatMap(speakers, (left, index) =>
      Array.map(Array.drop(speakers, index + 1), (right) => [left.key, right.key] as const),
    ),
    agentChats: Array.map(speakers, ({ key }) => ({
      personKey: key,
      conversations: Math.round(
        (AGENT_CHATS_PER_PERSON[key] ?? AGENT_CHATS_OTHERWISE) * options.scale,
      ),
    })),
  };
};
